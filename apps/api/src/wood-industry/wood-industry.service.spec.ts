import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WoodIndustryService } from './wood-industry.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';

describe('WoodIndustryService', () => {
  let service: WoodIndustryService;

  const mockProdOrder = {
    id: 'mo-1',
    code: 'MO-1404-0001',
    targetQuantity: 5,
    status: 'IN_PROGRESS',
    priority: 2,
    product: { name: 'یونیت کمد اداری ام‌دی‌اف', sku: 'MDF-CAB-001' },
    cuttingListItems: [
      {
        id: 'cut-1',
        partName: 'دیواره راست',
        lengthMm: 1800,
        widthMm: 550,
        thicknessMm: 16,
        isCut: true,
        isEdged: true,
        isCncDone: false,
        isAssembled: false,
      },
    ],
  };

  const mockCuttingPart = {
    id: 'cut-1',
    productionOrderId: 'mo-1',
    partName: 'دیواره چپ',
    materialType: 'ام‌دی‌اف سفید صابونی ۱۶ میل',
    lengthMm: 1800,
    widthMm: 550,
    thicknessMm: 16,
    quantity: 1,
    edgeL1: 'PVC 2mm',
    barcode: 'CUT-00001',
    status: 'PENDING',
    isCut: false,
    isEdged: false,
    isCncDone: false,
    isAssembled: false,
    productionOrder: { code: 'MO-1404-0001' },
  };

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ code: "1" }]),
    productionOrder: {
      findUnique: jest.fn().mockResolvedValue(mockProdOrder),
      findFirst: jest.fn().mockResolvedValue(mockProdOrder),
      findMany: jest.fn().mockResolvedValue([mockProdOrder]),
    },
    cuttingListItem: {
      findMany: jest.fn().mockResolvedValue([mockCuttingPart]),
      findUnique: jest.fn().mockResolvedValue(mockCuttingPart),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'cut-new', ...args.data })),
      update: jest.fn().mockImplementation((args) => Promise.resolve({ ...mockCuttingPart, ...args.data })),
    },
    woodOrderProfile: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'prf-new', ...args.data })),
      update: jest.fn().mockImplementation((args) => Promise.resolve({ ...args.data })),
    },
    productionScanLog: {
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'scan-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    installationOrder: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'inst-1', ...args.data })),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PostingService, useValue: { post: jest.fn() } },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
      ],
    }).compile();

    service = module.get<WoodIndustryService>(WoodIndustryService);
    jest.clearAllMocks();
  });

  it.each([
    { contract: null, revenue: null, grossProfit: null, profitMarginPercent: null },
    { contract: { totalAmount: 0 }, revenue: 0, grossProfit: -3940000, profitMarginPercent: null },
    { contract: { totalAmount: 4000000 }, revenue: 4000000, grossProfit: 60000, profitMarginPercent: 1.5 },
  ])('costs two square panels with contract $contract', async ({ contract, ...expected }) => {
    mockPrisma.productionOrder.findUnique.mockResolvedValueOnce({
      ...mockProdOrder,
      cuttingListItems: [{ lengthMm: 1000, widthMm: 1000, quantity: 2 }],
      consumedOffcuts: [],
      paintBatches: [],
      contract,
    });

    await expect(service.getOrderCosting(mockProdOrder.id)).resolves.toMatchObject({
      ...expected,
      partsCount: 2,
      totalAreaSqM: 2,
      breakdown: { totalCost: 3940000 },
    });
  });

  it('باید آیتم جدید لیست برش را با ابعاد، نوار لبه و بارکد یکتا ثبت کند', async () => {
    mockPrisma.productionOrder.findUnique.mockResolvedValue(mockProdOrder);
    mockPrisma.cuttingListItem.count.mockResolvedValue(0);

    const part = await service.addCuttingItem({
      productionOrderId: 'mo-1',
      partName: 'دیواره چپ',
      materialType: 'ام‌دی‌اف سفید صابونی',
      lengthMm: 1800,
      widthMm: 550,
      edgeL1: 'PVC 2mm',
    });

    expect(part.barcode).toBe('1');
    expect(part.lengthMm).toBe(1800);
    expect(mockPrisma.cuttingListItem.create).toHaveBeenCalled();
  });

  it('با شناسنامهٔ طراحی تأییدنشده، ورود قطعه به ایستگاه CNC متوقف می‌شود', async () => {
    mockPrisma.cuttingListItem.findUnique.mockResolvedValue({
      ...mockCuttingPart,
      designSnapshot: {
        templateCode: 'KD-DOOR-SHAKER',
        templateVersion: '1.0.0',
        partKey: 'panel',
        partName: 'درب قاب‌دار شیکر',
        geometry: { widthMm: 740, heightMm: 1990 },
        cncOps: [
          {
            id: 'cnc-panel',
            label: 'شیار روی پنل وسط',
            depthMm: null,
            depthSource: 'UNSET',
            toolFamily: null,
            machineProfileId: null,
          },
        ],
        readiness: {
          production: 'DESIGN_READY',
          issues: [
            {
              code: 'CNC_DEPTH_UNSET',
              severity: 'blocker',
              label: 'عمق «شیار روی پنل وسط» روی وجه رو تأیید نشده است.',
            },
          ],
        },
      },
    });

    await expect(
      service.processShopFloorScan({
        barcode: 'CUT-00001',
        stationCode: 'CNC',
        operatorName: 'اپراتور CNC',
      }),
    ).rejects.toMatchObject({
      response: { error: 'CNC_PROFILE_NOT_APPROVED' },
    });
  });

  it('رگرسیون ۳: شناسنامهٔ ناقص یا ادعای جعلی PRODUCTION_READY کلاینت بدون تأیید واقعی عملیات در سرور متوقف می‌شود', async () => {
    // ۱. شناسنامهٔ ناقص بدون readiness یا cncOps
    mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce({
      ...mockCuttingPart,
      designSnapshot: {
        templateCode: 'KD-DOOR-SHAKER',
      },
    });
    await expect(
      service.processShopFloorScan({
        barcode: 'CUT-00001',
        stationCode: 'CNC',
        operatorName: 'اپراتور CNC',
      }),
    ).rejects.toMatchObject({
      response: { error: 'CNC_PROFILE_NOT_APPROVED' },
    });

    // ۲. وضعیت ادعایی PRODUCTION_READY از سمت کلاینت ولی عملیات بدون عمق/ابزار/مسئول فنی
    mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce({
      ...mockCuttingPart,
      designSnapshot: {
        templateCode: 'KD-DOOR-SHAKER',
        templateVersion: '1.0.0',
        partKey: 'panel',
        partName: 'پنل وسط قاب',
        geometry: { widthMm: 740, heightMm: 1990 },
        cncOps: [
          {
            id: 'cnc-panel',
            label: 'شیار روی پنل وسط',
            depthMm: 6,
            depthSource: 'UNSET',
            toolFamily: null,
            machineProfileId: null,
            approvedBy: null,
          },
        ],
        readiness: {
          design: 'DESIGN_READY',
          production: 'PRODUCTION_READY',
          issues: [],
        },
      },
    });
    await expect(
      service.processShopFloorScan({
        barcode: 'CUT-00001',
        stationCode: 'CNC',
        operatorName: 'اپراتور CNC',
      }),
    ).rejects.toMatchObject({
      response: { error: 'CNC_PROFILE_NOT_APPROVED' },
    });

    // ۳. تغییر نسخه یا امضای هندسه پس از تأیید فنی (Stale approval)
    mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce({
      ...mockCuttingPart,
      thicknessMm: 16,
      designSnapshot: {
        templateCode: 'KD-DOOR-SHAKER',
        templateVersion: '1.1.0',
        paramsSignature: 'SIG-NEW-900',
        partKey: 'panel',
        partName: 'پنل وسط قاب',
        geometry: { widthMm: 740, heightMm: 1990 },
        cncOps: [
          {
            id: 'cnc-panel',
            label: 'شیار روی پنل وسط',
            depthMm: 6,
            depthSource: 'TECH_APPROVED',
            toolFamily: 'V-Bit 90',
            machineProfileId: 'BIESSE-01',
            approvedBy: 'مهندس فنی',
            approvedAt: '2026-11-21T10:00:00.000Z',
            approvedVersion: '1.0.0',
            paramsSignature: 'SIG-OLD-800',
          },
        ],
        readiness: {
          design: 'DESIGN_READY',
          production: 'PRODUCTION_READY',
          issues: [],
        },
      },
    });
    await expect(
      service.processShopFloorScan({
        barcode: 'CUT-00001',
        stationCode: 'CNC',
        operatorName: 'اپراتور CNC',
      }),
    ).rejects.toMatchObject({
      response: { error: 'CNC_PROFILE_NOT_APPROVED' },
    });
  });

  it('رگرسیون ۳: پس از تأیید معتبر پروفایل فنی و تطابق نسخه، عملیات CNC مجاز است و سفارش‌های قدیمی بدون designSnapshot نیز حفظ می‌شوند', async () => {
    // ۱. قطعهٔ کتابخانه‌ای با تأیید معتبر کامل
    mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce({
      ...mockCuttingPart,
      thicknessMm: 16,
      designSnapshot: {
        templateCode: 'KD-DOOR-SHAKER',
        templateVersion: '1.0.0',
        paramsSignature: 'SIG-VALID-1',
        partKey: 'panel',
        partName: 'پنل وسط قاب',
        geometry: { widthMm: 740, heightMm: 1990 },
        cncOps: [
          {
            id: 'cnc-panel',
            type: 'GROOVE',
            label: 'شیار روی پنل وسط',
            depthMm: 6,
            depthSource: 'TECH_APPROVED',
            toolFamily: 'V-Bit 90',
            machineProfileId: 'BIESSE-01',
            approvedBy: 'مهندس فنی',
            approvedAt: '2026-11-21T10:00:00.000Z',
            approvedVersion: '1.0.0',
            paramsSignature: 'SIG-VALID-1',
          },
        ],
        readiness: {
          design: 'DESIGN_READY',
          production: 'PRODUCTION_READY',
          issues: [],
        },
      },
    });

    const approvedScan = await service.processShopFloorScan({
      barcode: 'CUT-00001',
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(approvedScan.isSuccess).toBe(true);
    expect(approvedScan.part?.isCncDone).toBe(true);

    // ۲. سازگاری با سفارش‌های قدیمی (بدون designSnapshot)
    mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce({
      ...mockCuttingPart,
      designSnapshot: null,
    });
    const legacyScan = await service.processShopFloorScan({
      barcode: 'CUT-00001',
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(legacyScan.isSuccess).toBe(true);
  });

  it('باید اسکن بارکد قطعه در ایستگاه برش اره (SAW) را پردازش و ثبت کند', async () => {
    mockPrisma.cuttingListItem.findUnique.mockResolvedValue(mockCuttingPart);

    const scanResult = await service.processShopFloorScan({
      barcode: 'CUT-00001',
      stationCode: 'SAW',
      operatorName: 'احمد اپراتور برش',
    });

    expect(scanResult.type).toBe('CUTTING_PART');
    expect(scanResult.isSuccess).toBe(true);
    expect(mockPrisma.productionScanLog.create).toHaveBeenCalled();
  });

  it('باید ماتریس گزارش جامع تولید (FlexERP Matrix) را محاسبه کند', async () => {
    mockPrisma.productionOrder.findMany.mockResolvedValue([mockProdOrder]);

    const matrix = await service.getComprehensiveProductionMatrix();
    expect(matrix).toHaveLength(1);
    expect(matrix[0].code).toBe('MO-1404-0001');
    expect(matrix[0].totalParts).toBe(1);
    expect(matrix[0].cutCount).toBe(1);
    expect(matrix[0].edgeCount).toBe(1);
  });

  it('preserves COMPLETED production status on partial installation when finished receipt exists', async () => {
    const prodUpdate = jest.fn().mockResolvedValue({});
    const instFindUnique = jest.fn().mockResolvedValue({
      id: 'inst-k1',
      orderNumber: 'INST-K1',
      driverName: 'راننده',
      installerLead: 'نصاب',
      productionOrderId: 'mo-k1',
      productionOrder: {
        id: 'mo-k1',
        status: 'COMPLETED',
        currentStage: 'READY_FOR_DELIVERY',
        finishedReceipt: { id: 'inv-log-k1' },
      },
    });
    (mockPrisma.installationOrder as any).findUnique = instFindUnique;
    const tx = {
      installationOrder: { update: jest.fn().mockResolvedValue({ id: 'inst-k1', status: 'PARTIALLY_DELIVERED' }) },
      productionOrder: { update: prodUpdate },
      productionScanLog: { create: jest.fn().mockResolvedValue({}) },
      productionStageUpdate: { create: jest.fn().mockResolvedValue({}) },
    };
    (mockPrisma as any).$transaction = jest.fn((cb: any) => cb(tx));

    await service.updateInstallationStatus('inst-k1', {
      status: 'PARTIALLY_DELIVERED',
      items: [{ partName: 'درب', quantity: 1, status: 'SHORTAGE' }],
    } as any);

    expect(prodUpdate).not.toHaveBeenCalled();
  });

  it('accumulates actualMinutes when advancing stage from currentStationStartedAt', async () => {
    const started = new Date(Date.now() - 30 * 60_000);
    mockPrisma.productionOrder.findUnique.mockResolvedValueOnce({
      ...mockProdOrder,
      status: 'IN_PROGRESS',
      progressPercent: 15,
      actualMinutes: 10,
      currentStationStartedAt: started,
    } as any);
    const prodUpdate = jest.fn().mockImplementation((args) => Promise.resolve({ id: 'mo-1', ...args.data }));
    (mockPrisma.productionOrder as any).update = prodUpdate;
    (mockPrisma as any).$transaction = jest.fn().mockResolvedValue({});

    await service.advanceOrderStage('mo-1', { stage: 'CNC', operatorName: 'اپراتور' } as any);

    expect(prodUpdate).toHaveBeenCalled();
    const updatedData = prodUpdate.mock.calls[0][0].data;
    expect(updatedData.actualMinutes).toBeGreaterThanOrEqual(39.9);
    expect(updatedData.currentStationStartedAt).toBeInstanceOf(Date);
  });

  it('supports pieceIndex and requestId idempotency in reprintPartBarcode', async () => {
    const printCreate = jest.fn().mockResolvedValue({ id: 'log-1' });
    (mockPrisma as any).partBarcodePrintLog = {
      findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'log-1',
        barcode: 'CUT-00001-3',
        pieceIndex: 3,
        reason: 'DAMAGED_LABEL',
      }),
      create: printCreate,
    };
    mockPrisma.cuttingListItem.findUnique.mockResolvedValue({
      ...mockCuttingPart,
      quantity: 4,
      printCount: 1,
    });

    const first = await service.reprintPartBarcode('cut-1', {
      pieceIndex: 3,
      requestId: 'req-uuid-1',
      reason: 'DAMAGED_LABEL',
    });
    expect(first.printData.barcode).toBe('CUT-00001-3');
    expect(first.printData.pieceIndex).toBe(3);
    expect(printCreate).toHaveBeenCalledTimes(1);

    const duplicate = await service.reprintPartBarcode('cut-1', {
      pieceIndex: 3,
      requestId: 'req-uuid-1',
      reason: 'DAMAGED_LABEL',
    });
    expect((duplicate as any).idempotent).toBe(true);
    expect(printCreate).toHaveBeenCalledTimes(1);
  });

  it('creates an idempotent hardware PICK WorkTask from order BOM items', async () => {
    const taskCreate = jest.fn().mockResolvedValue({
      id: 'wt-1',
      kind: 'PICK',
      items: [{ id: 'wti-1', productId: 'hw-hinge', quantity: 20 }],
    });
    (mockPrisma as any).workTask = {
      findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'wt-1',
        kind: 'PICK',
        status: 'PENDING',
        items: [{ id: 'wti-1', productId: 'hw-hinge', quantity: 20 }],
      }),
      create: taskCreate,
    };
    mockPrisma.productionOrder.findUnique.mockResolvedValueOnce({
      id: 'mo-hw-1',
      code: 'MO-1404-0099',
      customerName: 'پروژه زعفرانیه',
      priority: 2,
      targetQuantity: 2,
      warehouseId: 'wh-hw',
      bom: {
        items: [
          {
            materialId: 'hw-hinge',
            quantity: 10,
            material: {
              inventories: [{ location: { id: 'loc-hw-1', warehouseId: 'wh-hw' } }],
            },
          },
        ],
      },
    } as any);

    const first = await service.createHardwarePickTask('mo-hw-1', 'u-mgr');
    expect(first.id).toBe('wt-1');
    expect(first.idempotent).toBe(false);
    expect(taskCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: 'PICK',
          priority: 'URGENT',
          warehouseId: 'wh-hw',
          idempotencyKey: 'wood-hw-pick:mo-hw-1',
          items: {
            create: [{ productId: 'hw-hinge', locationId: 'loc-hw-1', quantity: 20 }],
          },
        }),
      }),
    );

    const second = await service.createHardwarePickTask('mo-hw-1', 'u-mgr');
    expect(second.idempotent).toBe(true);
    expect(taskCreate).toHaveBeenCalledTimes(1);
  });
});
