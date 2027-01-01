import { BadRequestException, ConflictException, ValidationPipe } from '@nestjs/common';
import { WoodIndustryService } from '../wood-industry/wood-industry.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductionOrderStatus } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { CompleteOrderDto } from './dto/create-production-order.dto';
import { ManufacturingService } from './manufacturing.service';

describe('ManufacturingService', () => {
  let service: ManufacturingService;

  const mockProduct = {
    id: 'prod-cabinet-1',
    name: 'یونیت کمد اداری ام‌دی‌اف دو درب',
    sku: 'MDF-CAB-001',
    unit: 'دستگاه',
  };

  const mockWorkstationCutting = {
    id: 'ws-cut',
    code: 'WS-CUT',
    name: 'ایستگاه برش ورق',
    hourlyRate: 150000,
    capacityMinutesPerDay: 480,
  };

  const mockBom = {
    id: 'bom-1',
    code: 'BOM-CAB-001',
    name: 'فرمول ساخت کمد ام‌دی‌اف',
    productId: 'prod-cabinet-1',
    quantity: 1,
    unit: 'دستگاه',
    estimatedLaborCost: 250000,
    estimatedOverheadCost: 100000,
    items: [
      {
        id: 'bi-1',
        materialId: 'mat-mdf-sheet',
        quantity: 2,
        scrapPercentage: 5, // ۵ درصد پرت
      },
      {
        id: 'bi-2',
        materialId: 'mat-pvc-edge',
        quantity: 15,
        scrapPercentage: 0,
      },
    ],
    operations: [
      {
        id: 'bo-1',
        workstationId: 'ws-cut',
        step: 1,
        title: 'برش قطعات بدنه و طبقات',
      },
    ],
  };

  let orderState: any;

  const resetOrderState = () => {
    orderState = {
      id: 'mo-1',
      code: 'MO-2026-0001',
      bomId: 'bom-1',
      productId: 'prod-cabinet-1',
      targetQuantity: 10,
      completedQuantity: 0,
      scrapQuantity: 0,
      status: ProductionOrderStatus.PLANNED,
      totalMaterialCost: 5000000,
      totalLaborCost: 0,
      totalOverheadCost: 0,
      totalCost: 0,
      unitCost: 0,
      bom: mockBom,
      materials: [
        {
          id: 'issue-1',
          materialId: 'mat-mdf-sheet',
          plannedQuantity: 21, // 10 * 2 * 1.05
          issuedQuantity: 21,
          totalCost: 0,
        },
      ],
    };
  };

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: (fn: (tx: unknown) => unknown) => fn(mockPrisma),
    workstation: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'ws-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([mockWorkstationCutting]),
    },
    billOfMaterials: {
      findUnique: jest.fn().mockImplementation((args) => {
        if (args.where.id === 'bom-1') return Promise.resolve(mockBom);
        return Promise.resolve(null);
      }),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'bom-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([mockBom]),
    },
    product: {
      findUnique: jest.fn().mockResolvedValue(mockProduct),
    },
    productionOrder: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) =>
        Promise.resolve({
          id: 'mo-1',
          code: args.data.code,
          bomId: args.data.bomId,
          productId: args.data.productId,
          targetQuantity: args.data.targetQuantity,
          status: ProductionOrderStatus.PLANNED,
          totalMaterialCost: 0,
          totalLaborCost: 0,
          totalOverheadCost: 0,
          totalCost: 0,
          unitCost: 0,
          materials: args.data.materials.create.map((m: any, idx: number) => ({
            id: `issue-${idx + 1}`,
            materialId: m.materialId,
            plannedQuantity: m.plannedQuantity,
            issuedQuantity: 0,
            unitCost: 0,
            totalCost: 0,
          })),
          operations: args.data.operations.create.map((o: any, idx: number) => ({
            id: `order-op-${idx + 1}`,
            workstationId: o.workstationId,
            step: o.step,
            title: o.title,
            status: 'PENDING',
          })),
        }),
      ),
      findUnique: jest.fn().mockImplementation((args) =>
        Promise.resolve({
          ...orderState,
          id: args.where.id,
        }),
      ),
      update: jest.fn().mockImplementation((args) => {
        orderState = { ...orderState, ...args.data };
        return Promise.resolve({
          id: args.where.id,
          ...args.data,
        });
      }),
      updateMany: jest.fn().mockImplementation((args) => {
        const excluded = args.where?.status?.notIn ?? [];
        if (orderState.id !== args.where?.id || excluded.includes(orderState.status)) {
          return Promise.resolve({ count: 0 });
        }
        orderState = { ...orderState, ...args.data };
        return Promise.resolve({ count: 1 });
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    productionMaterialIssue: {
      update: jest.fn().mockResolvedValue({}),
    },
    productionOrderOperation: {
      findFirst: jest.fn().mockResolvedValue({ id: 'op-1', status: 'PENDING' }),
      update: jest.fn().mockImplementation((args) => Promise.resolve({ id: args.where.id, ...args.data })),
    },
    qualityCheck: {
      findFirst: jest.fn().mockResolvedValue({ id: 'qc-pass', passed: true, inspectedAt: new Date() }),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'qc-1', ...args.data })),
    },
    purchaseInvoiceLine: {
      findFirst: jest.fn().mockResolvedValue({ buyPrice: 450000 }),
    },
    inventoryLog: {
      create: jest.fn().mockResolvedValue({}),
    },
  };

  const mockInventoryOp = {
    execute: jest.fn().mockResolvedValue({}),
  };
  const mockReserveForStart = jest.fn().mockResolvedValue({ feasibilityStatus: "READY_FOR_PRODUCTION" });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ManufacturingService,
        {provide: WoodIndustryService, useValue: {reserveForStart: mockReserveForStart}},
        { provide: PrismaService, useValue: mockPrisma },
        { provide: InventoryOperationService, useValue: mockInventoryOp },
      ],
    }).compile();

    service = module.get<ManufacturingService>(ManufacturingService);
    jest.clearAllMocks();
    resetOrderState();
  });

  it('should create a workstation correctly', async () => {
    const ws = await service.createWorkstation({
      code: 'WS-CUT',
      name: 'ایستگاه برش ورق',
      hourlyRate: 150000,
    });
    expect(ws.code).toBe('WS-CUT');
    expect(mockPrisma.workstation.create).toHaveBeenCalled();
  });

  it('lists active dedicated machine workstations for independent scheduling', async () => {
    const dedicatedCnc1 = {
      id: 'ws-cnc-1',
      code: 'MCH-CNC-1',
      name: 'سی‌ان‌سی ۱ (CNC-1)',
      isDedicatedMachineStation: true,
      isActive: true,
      machines: [{ id: 'm1', code: 'CNC-1', name: 'سی‌ان‌سی ۱', status: 'ACTIVE', stationCode: 'CNC' }],
      _count: { orderOperations: 2, bomOperations: 1 },
    };
    const dedicatedCnc2 = {
      id: 'ws-cnc-2',
      code: 'MCH-CNC-2',
      name: 'سی‌ان‌سی ۲ (CNC-2)',
      isDedicatedMachineStation: true,
      isActive: true,
      machines: [{ id: 'm2', code: 'CNC-2', name: 'سی‌ان‌سی ۲', status: 'ACTIVE', stationCode: 'CNC' }],
      _count: { orderOperations: 0, bomOperations: 1 },
    };
    mockPrisma.workstation.findMany.mockResolvedValueOnce([dedicatedCnc1, dedicatedCnc2]);

    const list = await service.listWorkstations();
    expect(list).toHaveLength(2);
    expect(list[0].isDedicatedMachineStation).toBe(true);
    expect(list[0].machines[0].code).toBe('CNC-1');
    expect(list[1].machines[0].code).toBe('CNC-2');
    expect(mockPrisma.workstation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true },
        include: expect.objectContaining({
          machines: expect.any(Object),
        }),
      }),
    );
  });

  it('should create a production order and calculate material requirement with scrap percentage', async () => {
    const order = await service.createOrder({
      bomId: 'bom-1',
      productId: 'prod-cabinet-1',
      targetQuantity: 10, // سفارش ۱۰ عدد کمد
    });

    expect(order.status).toBe(ProductionOrderStatus.PLANNED);
    expect(order.materials.length).toBe(2);

    // ۲ ورق به ازای هر کمد + ۵ درصد ضایعات = ۱۰ * ۲ * ۱.۰۵ = ۲۱ ورق MDF
    const mdfRequirement = order.materials.find((m: any) => m.materialId === 'mat-mdf-sheet');
    expect(mdfRequirement?.plannedQuantity).toBe(21);

    // ۱۵ متر نوار PVC بدون ضایعات = ۱۵۰ متر
    const pvcRequirement = order.materials.find((m: any) => m.materialId === 'mat-pvc-edge');
    expect(pvcRequirement?.plannedQuantity).toBe(150);
  });

  it('should transition order to in-progress when started', async () => {
    const res = await service.startOrder('mo-1');
    expect(res.status).toBe(ProductionOrderStatus.IN_PROGRESS);
    expect(mockPrisma.productionOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'mo-1', status: 'PLANNED' },
        data: expect.objectContaining({ status: ProductionOrderStatus.IN_PROGRESS }),
      }),
    );
  });

  it('starts partial work with shortages and never reserves or deducts inventory', async () => {
    mockReserveForStart.mockResolvedValueOnce({
      warehouseId: 'wh',
      feasibilityStatus: 'REQUIRES_PURCHASE',
      hasShortage: true,
      materials: [{ productId: 'mat-mdf-sheet', materialName: 'MDF', unit: 'ورق', requiredQty: 21, stockQty: 5, shortageQty: 16 }],
    });

    const res = await service.startOrder('mo-1');

    expect(res.status).toBe(ProductionOrderStatus.IN_PROGRESS);
    expect((res as any).shortageReport).toMatchObject({
      hasShortage: true,
      materials: [expect.objectContaining({ materialName: 'MDF', shortageQty: 16 })],
    });
    expect(mockInventoryOp.execute).not.toHaveBeenCalled();
  });

  it.each([0, 20])('blocks a batch with only %i of 21 material units issued', async issued => {
    orderState.status = ProductionOrderStatus.QUALITY_CHECK;
    orderState.materials[0].issuedQuantity = issued;
    await expect(service.completeOrder('mo-1', { completedQuantity: 10, targetLocationId: 'loc-1' })).rejects.toThrow('حواله مصرف');
    expect(mockInventoryOp.execute).not.toHaveBeenCalled();
  });

  it('should complete production order and calculate accurate COGM (total and unit cost)', async () => {
    orderState.status = ProductionOrderStatus.QUALITY_CHECK;
    const completed = await service.completeOrder('mo-1', {
      completedQuantity: 10,
      scrapQuantity: 0,
      laborCost: 2500000,
      overheadCost: 1000000,
      targetLocationId: 'loc-finished-goods',
    });

    expect(completed.status).toBe(ProductionOrderStatus.COMPLETED);
    // کل بهای تمام‌شده: ۵،۰۰۰،۰۰۰ مواد + ۲،۵۰۰،۰۰۰ دستمزد + ۱،۰۰۰،۰۰۰ سربار = ۸،۵۰۰،۰۰۰ تومان
    expect(completed.totalCost).toBe(8500000);
    // بهای تمام‌شده هر واحد: ۸،۵۰۰،۰۰۰ / ۱۰ = ۸۵۰،۰۰۰ تومان
    expect(completed.unitCost).toBe(850000);

    // ورود ۱۰ واحد محصول به انبار مقصد به‌صورت اتمیک از طریق InventoryOperationService
    expect(mockInventoryOp.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'IN',
        source: 'MANUAL',
        productId: 'prod-cabinet-1',
        locationId: 'loc-finished-goods',
        quantity: 10,
        unitPrice: 850000,
        clearNegative: false,
      }),
      expect.anything(),
    );
  });

  it('prevents double-completion under concurrency and never double-credits inventory', async () => {
    // Simulate two concurrent requests entering the transaction before either updates status:
    // Both see PLANNED on findUnique, but updateMany atomically claims completion for only the first.
    let statusInDb = ProductionOrderStatus.QUALITY_CHECK;
    const txOrder = {
      findUnique: jest.fn().mockImplementation(async () => ({
        ...orderState,
        status: ProductionOrderStatus.QUALITY_CHECK, // Both transactions read stale QUALITY_CHECK before lock/updateMany
      })),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        if (where.status?.notIn?.includes(statusInDb)) {
          return { count: 0 };
        }
        statusInDb = data.status;
        orderState = { ...orderState, ...data };
        return { count: 1 };
      }),
    };
    const concurrentPrisma: any = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: (fn: (tx: unknown) => unknown) =>
        fn({
          $queryRaw: concurrentPrisma.$queryRaw,
          productionOrder: txOrder,
          qualityCheck: {
            findFirst: jest.fn().mockResolvedValue({ id: 'qc-pass', passed: true }),
          },
        }),
    };
    const concurrentService = new ManufacturingService(
      concurrentPrisma,
      mockInventoryOp as any,
      { reserveForStart: mockReserveForStart } as any,
    );

    const results = await Promise.allSettled([
      concurrentService.completeOrder('mo-1', {
        completedQuantity: 5,
        targetLocationId: 'loc-finished-goods',
      }),
      concurrentService.completeOrder('mo-1', {
        completedQuantity: 5,
        targetLocationId: 'loc-finished-goods',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(concurrentPrisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(mockInventoryOp.execute).toHaveBeenCalledTimes(1);
  });

  it('rejects fractional completedQuantity when targetLocationId is set and validates CompleteOrderDto minimums', async () => {
    await expect(
      service.completeOrder('mo-1', {
        completedQuantity: 0.4,
        targetLocationId: 'loc-finished-goods',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.completeOrder('mo-1', {
        completedQuantity: -1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(mockInventoryOp.execute).not.toHaveBeenCalled();

    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    for (const invalidBody of [
      { completedQuantity: -1 },
      { completedQuantity: 1, scrapQuantity: -0.5 },
      { completedQuantity: 1, laborCost: -100 },
      { completedQuantity: 1, overheadCost: -50 },
    ]) {
      await expect(
        pipe.transform(invalidBody, { type: 'body', metatype: CompleteOrderDto }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('requires targetLocationId when completedQuantity > 0 (Bug 3)', async () => {
    orderState.status = ProductionOrderStatus.QUALITY_CHECK;
    await expect(
      service.completeOrder('mo-1', { completedQuantity: 5 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockInventoryOp.execute).not.toHaveBeenCalled();
  });

  it('requires LATEST QC to be passed and blocks pass->fail or missing QC (Bug 24)', async () => {
    orderState.status = ProductionOrderStatus.QUALITY_CHECK;
    // بدون هیچ بازرسی
    mockPrisma.qualityCheck.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.completeOrder('mo-1', {
        completedQuantity: 5,
        targetLocationId: 'loc-finished-goods',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // بازرسی اول قبول و بازرسی دوم مردود → آخرین نتیجه مردود است
    mockPrisma.qualityCheck.findFirst.mockResolvedValueOnce({
      id: 'qc-2',
      passed: false,
      inspectedAt: new Date(),
    });
    await expect(
      service.completeOrder('mo-1', {
        completedQuantity: 5,
        targetLocationId: 'loc-finished-goods',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks late QC on COMPLETED order, requires defects on fail, locks inspectorName, and advances monotonic inspectedAt (Bugs 23 & 24)', async () => {
    orderState.status = ProductionOrderStatus.IN_PROGRESS;
    // مردودی بدون شرح ایراد رد می‌شود
    await expect(
      service.recordQualityCheck('mo-1', { passed: false, checklist: {} }, { fullName: 'بازرس واقعی', role: 'MANAGER' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // سفارش تکمیل‌شده اجازه ثبت QC ندارد
    orderState.status = ProductionOrderStatus.COMPLETED;
    await expect(
      service.recordQualityCheck('mo-1', { passed: true, checklist: {} }, { fullName: 'بازرس واقعی', role: 'MANAGER' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // ثبت با کاربر واقعی (جلوگیری از جعل نام توسط غیرمدیر) + زمان صعودی در میلی‌ثانیه یکسان
    orderState.status = ProductionOrderStatus.QUALITY_CHECK;
    const sameMs = new Date(Date.now() + 5000);
    mockPrisma.qualityCheck.findFirst.mockResolvedValueOnce({ inspectedAt: sameMs });
    await service.recordQualityCheck(
      'mo-1',
      { inspectorName: 'نام جعلی', passed: false, defects: 'لب‌پریدگی نوار', checklist: { edgeFinishing: false } },
      { fullName: 'علی رضایی', role: 'MANAGER' },
    );
    expect(mockPrisma.qualityCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        inspectorName: 'علی رضایی',
        passed: false,
        defects: 'لب‌پریدگی نوار',
        inspectedAt: new Date(sameMs.getTime() + 1),
      }),
    });
    expect(orderState.status).toBe(ProductionOrderStatus.IN_PROGRESS);
  });

  it('blocks QC & completion on DRAFT/PLANNED orders, allows 100% scrap close after failed QC, rejects 0/0, and locks operations after COMPLETED', async () => {
    orderState.status = ProductionOrderStatus.PLANNED;
    await expect(
      service.recordQualityCheck('mo-1', { passed: true, checklist: {} }, { fullName: 'بازرس', role: 'MANAGER' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.completeOrder('mo-1', { completedQuantity: 5, targetLocationId: 'loc-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // مجموع ۰+۰ رد می‌شود
    orderState.status = ProductionOrderStatus.IN_PROGRESS;
    await expect(
      service.completeOrder('mo-1', { completedQuantity: 0, scrapQuantity: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // بستن با ۱۰۰٪ ضایعات پس از مردودی QC (بدون نیاز به جعل قبولی QC)
    mockPrisma.qualityCheck.findFirst.mockResolvedValueOnce({ id: 'qc-fail', passed: false });
    const scrapped = await service.completeOrder('mo-1', {
      completedQuantity: 0,
      scrapQuantity: 10,
    });
    expect(scrapped.status).toBe(ProductionOrderStatus.COMPLETED);
    expect(scrapped.scrapQuantity).toBe(10);

    // ویرایش عملیات بعد از تکمیل سفارش مجاز نیست
    mockPrisma.productionOrderOperation.findFirst.mockResolvedValueOnce({
      id: 'op-1',
      productionOrder: { status: ProductionOrderStatus.COMPLETED },
    });
    await expect(
      service.updateOperation('mo-1', 'op-1', { status: 'PENDING' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('scales estimatedLaborCost and estimatedOverheadCost by BOM batch quantity (bom.quantity > 1)', async () => {
    orderState.status = ProductionOrderStatus.QUALITY_CHECK;
    orderState.bom = {
      ...mockBom,
      quantity: 10,
      estimatedLaborCost: 500_000, // ۵۰۰ هزار برای دسته ۱۰ عددی → ۵۰ هزار به ازای هر واحد
      estimatedOverheadCost: 200_000, // ۲۰۰ هزار برای دسته ۱۰ عددی → ۲۰ هزار به ازای هر واحد
    };
    orderState.totalMaterialCost = 1_000_000;
    mockPrisma.qualityCheck.findFirst.mockResolvedValueOnce({ id: 'qc-pass', passed: true });

    const done = await service.completeOrder('mo-1', {
      completedQuantity: 4,
      scrapQuantity: 0,
      targetLocationId: 'loc-1',
    });

    expect(done.totalLaborCost).toBe(200_000);
    expect(done.totalOverheadCost).toBe(80_000);
    expect(done.totalCost).toBe(1_280_000);
    expect(done.unitCost).toBe(320_000);
  });
});
