import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { CompileStudioDraftDto, OrderCuttingRowDto } from './dto/wood-industry.dto';
import { CALIBRATION_KEYS, initialWorkshopStandards } from '@warehouse-os/wood-engine';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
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
    stationHandoverLog: {
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'handover-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    installationOrder: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'inst-1', ...args.data })),
    },
    workshopServiceRate: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    productPrice: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    defectDossier: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    product: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    crmLead: {
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'lead-1', ...args.data })),
    },
    woodOffcut: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'offcut-1', ...args.data })),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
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
  ])('costs two square panels with contract $contract using DB service rates', async ({ contract, ...expected }) => {
    mockPrisma.workshopServiceRate.findMany.mockResolvedValueOnce([
      { name: 'RAW_SHEET_SQM', unit: 'مترمربع', amount: 1400000 },
      { name: 'LABOR_SQM', unit: 'مترمربع', amount: 450000 },
      { name: 'OVERHEAD_SQM', unit: 'مترمربع', amount: 120000 },
    ]);
    mockPrisma.productionOrder.findUnique.mockResolvedValueOnce({
      ...mockProdOrder,
      cuttingListItems: [{ lengthMm: 1000, widthMm: 1000, quantity: 2 }],
      consumedOffcuts: [],
      paintBatches: [],
      contract,
    });

    await expect(service.getOrderCosting(mockProdOrder.id)).resolves.toMatchObject({
      ...expected,
      costStatus: 'COMPLETE',
      isComplete: true,
      partsCount: 2,
      totalAreaSqM: 2,
      breakdown: { totalCost: 3940000 },
    });
  });

  it('does NOT fabricate rates, profit, stock=35, offcut value 1.8M, or 09120000000 when DB data is missing', async () => {
    mockPrisma.workshopServiceRate.findMany.mockResolvedValueOnce([]);
    mockPrisma.productionOrder.findUnique.mockResolvedValueOnce({
      ...mockProdOrder,
      cuttingListItems: [{ lengthMm: 1000, widthMm: 1000, quantity: 2, edgeL1: 'PVC' }],
      consumedOffcuts: [],
      paintBatches: [],
      contract: { totalAmount: 10000000 },
    });
    const unpricedCosting = await service.getOrderCosting(mockProdOrder.id);
    expect(unpricedCosting.breakdown.totalCost).toBe(0);
    expect(unpricedCosting.costStatus).toBe('NO_RATES');
    expect(unpricedCosting.isComplete).toBe(false);
    expect(unpricedCosting.grossProfit).toBeNull();
    expect(unpricedCosting.profitMarginPercent).toBeNull();
    expect(unpricedCosting.missingCostItems.length).toBeGreaterThan(0);

    const est = await service.calculateSmartMaterialOptimization({
      sheetPriceRials: 1000000,
      cutPricePerSheet: 50000,
      pvcPricePerMeter: 10000,
      parts: [{ id: 'p1', name: 'درب', materialType: 'MDF ناموجود', lengthMm: 500, widthMm: 500, thicknessMm: 18, quantity: 1 }],
    });
    expect(est.warehouseStatus.statusLevel).toBe('UNMATCHED_PRODUCT');
    expect(est.warehouseStatus.currentStockQty).toBeNull();
    expect(est.warehouseStatus.productSku).toBeNull();
    expect(est.summary.wasteReductionScore).toBe(0);

    (mockPrisma as any).shopSettings = { findUnique: jest.fn().mockResolvedValue({ storedUnit: 'RIAL' }) };
    const leadRes = await service.createDesignerOrder({
      projectTitle: 'پروژه تست',
      clientName: 'خریدار',
      parts: [],
    } as any);
    expect(mockPrisma.crmLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ contactPhone: '' }),
      }),
    );
    expect(leadRes.code).toMatch(/^DSGN-\d{4}-\d{4}$/);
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
      $queryRaw: jest.fn(),
      installationOrder: { findUnique: instFindUnique, update: jest.fn().mockResolvedValue({ id: 'inst-k1', status: 'PARTIALLY_DELIVERED' }) },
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

    await service.advanceOrderStage('mo-1', { stage: 'CNC', operatorName: 'اپراتور', reason: 'انتقال دستی جهت تست' } as any);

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

  describe('BUG-01: paused order (isPaused = true) exclusion and gates', () => {
    const pausedMessage = 'این سفارش متوقف شده است؛ تا فعال‌سازی دوباره امکان ثبت کار نیست';

    it('excludes orders with isPaused=true from getStationQueue (both Prisma where and result filter)', async () => {
      const pausedOrder = {
        id: 'ord-paused',
        code: '59C01P',
        status: 'IN_PROGRESS',
        isPaused: true,
        currentStage: 'SAW',
        customRoute: ['SAW', 'QC_PACK'],
        createdAt: new Date(),
        cuttingListItems: [
          { id: 'p-1', currentStationCode: 'SAW', pieceStatuses: [{ index: 1, currentStationCode: 'SAW' }] },
        ],
      };
      const activeOrder = {
        ...pausedOrder,
        id: 'ord-active',
        code: '59C01A',
        isPaused: false,
      };
      (mockPrisma as any).workstation = { findUnique: jest.fn().mockResolvedValue({ code: 'SAW', name: 'برش' }) };
      mockPrisma.productionOrder.findMany.mockResolvedValueOnce([pausedOrder, activeOrder] as any);

      const queue = await service.getStationQueue('SAW');

      expect(mockPrisma.productionOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ isPaused: false }),
        }),
      );
      expect(queue.orders).toHaveLength(1);
      expect(queue.orders[0].id).toBe('ord-active');
    });

    it('blocks processShopFloorScan, processStationHandover, processStationBatchReview, acceptStationWork, advanceOrderStage, packing.finish, and tracking.startWorkSession when isPaused=true', async () => {
      const pausedOrder = {
        id: 'ord-paused-2',
        code: '59C02P',
        status: 'IN_PROGRESS',
        isPaused: true,
        customRoute: ['SAW', 'EDGE', 'QC_PACK'],
        cuttingListItems: [{ id: 'part-p1', partName: 'بدنه', quantity: 1, currentStationCode: 'SAW' }],
      };

      // 1. processShopFloorScan (CUTTING_PART)
      mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce({
        id: 'part-p1',
        barcode: '59C02P-R01',
        productionOrderId: pausedOrder.id,
        productionOrder: pausedOrder,
        designSnapshot: null,
      } as any);
      await expect(
        service.processShopFloorScan({ barcode: '59C02P-R01', stationCode: 'SAW', operatorName: 'op' }),
      ).rejects.toThrow(pausedMessage);

      // 2. processShopFloorScan (PRODUCTION_ORDER)
      mockPrisma.cuttingListItem.findUnique.mockResolvedValueOnce(null);
      (mockPrisma.cuttingListItem as any).findFirst = jest.fn().mockResolvedValueOnce(null);
      mockPrisma.woodOrderProfile.findUnique.mockResolvedValueOnce(null);
      (mockPrisma.productionOrder as any).findFirst = jest.fn().mockResolvedValueOnce(pausedOrder);
      await expect(
        service.processShopFloorScan({ barcode: '59C02P', stationCode: 'SAW', operatorName: 'op' }),
      ).rejects.toThrow(pausedMessage);

      // 3. processStationHandover
      mockPrisma.productionOrder.findUnique.mockResolvedValueOnce(pausedOrder as any);
      await expect(
        service.processStationHandover(
          {
            productionOrderId: pausedOrder.id,
            partId: 'part-p1',
            pieceIndex: 1,
            fromStationCode: 'SAW',
            toStationCode: 'EDGE',
            status: 'ACCEPTED',
          },
          { userId: 'mgr', role: 'MANAGER', fullName: 'مدیر' },
        ),
      ).rejects.toThrow(pausedMessage);

      // 4. processStationBatchReview
      mockPrisma.productionOrder.findUnique.mockResolvedValueOnce(pausedOrder as any);
      await expect(
        service.processStationBatchReview(
          pausedOrder.id,
          { currentStationCode: 'EDGE', action: 'APPROVE_ALL' },
          { userId: 'mgr', role: 'MANAGER', fullName: 'مدیر' },
        ),
      ).rejects.toThrow(pausedMessage);

      // 5. acceptStationWork
      mockPrisma.productionOrder.findUnique.mockResolvedValueOnce(pausedOrder as any);
      await expect(service.acceptStationWork(pausedOrder.id, 'اپراتور')).rejects.toThrow(pausedMessage);

      // 6. advanceOrderStage
      mockPrisma.productionOrder.findUnique.mockResolvedValueOnce(pausedOrder as any);
      await expect(
        service.advanceOrderStage(pausedOrder.id, { stage: 'EDGE', reason: 'انتقال' } as any),
      ).rejects.toThrow(pausedMessage);

      // 7. WorkshopPackingService.finish
      const packingTx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: pausedOrder.id }]),
        productionOrder: { findUnique: jest.fn().mockResolvedValue(pausedOrder) },
      };
      const packingService = new WorkshopPackingService(
        { $transaction: (fn: any) => fn(packingTx) } as any,
        { execute: jest.fn() } as any,
      );
      await expect(
        packingService.finish(
          pausedOrder.id,
          { stationCode: 'QC_PACK', packedPieces: [] } as any,
          { userId: 'mgr', username: 'mgr', role: 'MANAGER' },
        ),
      ).rejects.toThrow(BadRequestException);

      // 8. WorkshopTrackingService.startWorkSession
      const trackingTx = {
        operatorWorkSession: { findUnique: jest.fn().mockResolvedValue(null) },
        productionOrder: { findUnique: jest.fn().mockResolvedValue(pausedOrder) },
      };
      const trackingService = new WorkshopTrackingService({
        $transaction: (fn: any) => fn(trackingTx),
      } as any);
      await expect(
        trackingService.startWorkSession(
          { requestId: 'req-paused-1', stationCode: 'SAW', productionOrderId: pausedOrder.id },
          { userId: 'op-1', role: 'STAFF' },
        ),
      ).rejects.toThrow(pausedMessage);
    });
  });

  describe('OrderCuttingRowDto & buildCuttingRow door metadata continuity', () => {
    it('accepts optional door metadata under ValidationPipe(whitelist, forbidNonWhitelisted) and persists it in designSnapshot.params', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });

      const validated = await pipe.transform(
        {
          partName: 'درب نئوکلاسیک',
          materialType: 'MDF خام ۱۸',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 18,
          quantity: 2,
          itemKind: 'DOOR',
          doorModelCode: 'DN 2030',
          ralCode: 'RAL 7035',
          ralNameFa: 'طوسی روشن',
          colorHex: '#D7D7D7',
          colorAssignMode: 'RAL',
          hingeSide: 'left',
          hingeCount: 2,
          hasHingeHoles: true,
          steelStrip: 'gold',
          liner: 'vertical',
          miter: '45_top',
          cncOversizeMm: 3,
          doorControlSpecs: {
            finishType: 'POLYURETHANE',
            glassPattern: '2x2',
            packaging: 'premium',
          },
        },
        { type: 'body', metatype: OrderCuttingRowDto },
      );

      expect(validated.doorModelCode).toBe('DN 2030');
      expect(validated.ralCode).toBe('RAL 7035');
      expect(validated.cncOversizeMm).toBe(3);

      const row = (service as any).buildCuttingRow(validated, 'BC-DOOR-1', 'SAW');
      expect(row.designSnapshot?.params).toMatchObject({
        itemKind: 'DOOR',
        doorModelCode: 'DN 2030',
        ralCode: 'RAL 7035',
        ralNameFa: 'طوسی روشن',
        colorHex: '#D7D7D7',
        colorAssignMode: 'RAL',
        hingeSide: 'left',
        hingeCount: 2,
        hasHingeHoles: true,
        steelStrip: 'gold',
        liner: 'vertical',
        miter: '45_top',
        cncOversizeMm: 3,
        finishType: 'POLYURETHANE',
        glassPattern: '2x2',
        packaging: 'premium',
      });
    });
  });

  describe('Phase 2 Wave 0: P1 API persistence & P2 CompileStudioDraftDto validation', () => {
    it('P2: CompileStudioDraftDto rejects payloadHash with 400 under forbidNonWhitelisted and accepts the 6 whitelisted keys', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });

      const validPayload = {
        studioDraft: { draftVersion: 2, projectDefaults: {}, rows: [] },
        idempotencyKey: 'idem-wave0-1',
        expectedRevision: 0,
        acknowledgeDfmWarnings: true,
        warningAcknowledgmentNote: 'تایید سرپرست',
        reason: 'STUDIO_COMPILE',
      };

      const validated = await pipe.transform(validPayload, {
        type: 'body',
        metatype: CompileStudioDraftDto,
      });
      expect(validated).toMatchObject(validPayload);

      await expect(
        pipe.transform(
          {
            ...validPayload,
            payloadHash: 'client-forged-hash-must-be-rejected',
          },
          { type: 'body', metatype: CompileStudioDraftDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('P1: pressOversizePerSideMm 10 -> 15mm updates cutDims (920 -> 930mm) on 50 inherited doors via compileAndSyncStudioOrder while unrelated ribSpacingMm preserves existing barcodes', async () => {
      const orders = new Map<string, any>();
      const items = new Map<string, any>();
      const revisions = new Map<string, any>();
      let seq = 1;
      const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

      orders.set('ord-p1-50', {
        id: 'ord-p1-50',
        code: '59S501',
        status: 'DRAFT',
        customRoute: [],
        currentRevisionNumber: 0,
        activeRevisionId: null,
        engineSnapshot: null,
        lastPartSeq: 0,
        lastRowSeq: 0,
      });

      let pieceSeq = 0;
      const txProxy: any = {
        $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
          const sql = Array.isArray(strings) ? strings.join('') : String(strings);
          if (sql.includes('UPDATE "ProductionOrder"')) {
            const delta = Number(values[0] ?? 0);
            pieceSeq += delta;
            return [{ lastPieceNumber: pieceSeq }];
          }
          return [{ id: 'ord-p1-50' }];
        }),
        productionOrder: {
          findUnique: jest.fn(async ({ where }: any) => {
            const o = orders.get(where.id);
            if (!o) return null;
            return {
              ...clone(o),
              cuttingListItems: Array.from(items.values())
                .filter((it) => it.productionOrderId === o.id)
                .map((it) => clone(it)),
            };
          }),
          update: jest.fn(async ({ where, data }: any) => {
            const cur = orders.get(where.id);
            const next = { ...cur, ...clone(data) };
            orders.set(where.id, next);
            return clone(next);
          }),
        },
        cuttingListItem: {
          findMany: jest.fn(async ({ where }: any = {}) =>
            Array.from(items.values())
              .filter((it) => !where?.productionOrderId || it.productionOrderId === where.productionOrderId)
              .map((it) => clone(it)),
          ),
          create: jest.fn(async ({ data }: any) => {
            const id = `cut-${seq++}`;
            const row = { id, completedStations: [], isCut: false, isEdged: false, isCncDone: false, isAssembled: false, ...clone(data) };
            items.set(id, row);
            return clone(row);
          }),
          deleteMany: jest.fn(async ({ where }: any) => {
            const ids: string[] = where?.id?.in ?? [];
            let count = 0;
            for (const id of ids) {
              if (items.delete(id)) count++;
            }
            return { count };
          }),
        },
        assemblyPieceBinding: {
          findMany: jest.fn(async () => []),
          deleteMany: jest.fn(async () => ({ count: 0 })),
        },
        productionOrderRevision: {
          findUnique: jest.fn(async () => null),
          findFirst: jest.fn(async () => null),
          create: jest.fn(async ({ data }: any) => {
            const id = `rev-${seq++}`;
            const r = { id, ...clone(data) };
            revisions.set(id, r);
            return clone(r);
          }),
          update: jest.fn(async ({ where, data }: any) => {
            const cur = revisions.get(where.id);
            const next = { ...cur, ...clone(data) };
            revisions.set(where.id, next);
            return clone(next);
          }),
        },
      };

      const p1Prisma: any = {
        ...txProxy,
        $transaction: jest.fn(async (cb: any) => cb(txProxy)),
      };

      const mod: TestingModule = await Test.createTestingModule({
        providers: [
          WoodIndustryService,
          { provide: PrismaService, useValue: p1Prisma },
          { provide: PostingService, useValue: { post: jest.fn() } },
          { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
          { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
        ],
      }).compile();
      const p1Service = mod.get<WoodIndustryService>(WoodIndustryService);

      const calibrated: Record<string, any> = {};
      for (const k of CALIBRATION_KEYS) {
        calibrated[k] = { status: k === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED' };
      }

      const makeStandards = (ribSpacingMm: number) => ({
        ...initialWorkshopStandards(),
        ribSpacingMm,
        sheetLimits: {
          sheet_std: {
            widthMm: 2800,
            heightMm: 2070,
            materialIds: ['oak_18'],
            verificationStatus: 'WORKSHOP_VERIFIED',
          },
        },
        cncBedLimits: {
          cnc_main: { widthMm: 3000, heightMm: 2100, verificationStatus: 'WORKSHOP_VERIFIED' },
        },
        materialLimits: {
          oak_18: {
            minRadiusMm: 200,
            thicknessToleranceMm: 0.2,
            adhesiveMm: 0,
            veneerMm: 0,
            bendable: true,
            verificationStatus: 'MATERIAL_VERIFIED',
          },
        },
        calibration: { standards: calibrated },
      });

      const make50Draft = (pressOversizeMm: number, ribSpacingMm: number) => ({
        draftVersion: 2 as const,
        workshopStandards: makeStandards(ribSpacingMm),
        projectDefaults: {
          materialId: 'oak_18',
          materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
          thicknessMm: 18,
          sheetId: 'sheet_std',
          cncBedId: 'cnc_main',
          pressOversizePerSideMm: { state: 'VALUE' as const, value: pressOversizeMm },
        },
        rows: Array.from({ length: 50 }, (_, idx) => ({
          studioRowId: `Door-${String(idx + 1).padStart(2, '0')}`,
          rowOrder: idx,
          label: `درب ${idx + 1}`,
          quantity: 1,
          kind: 'FLAT_PANEL' as const,
          spec: {
            productCategory: 'DOOR',
            widthMm: 900,
            heightMm: 2000,
            thicknessMm: 18,
            edgeBandsMm: { state: 'EXPLICIT_ZERO' },
            pressOversizePerSideMm: { state: 'INHERITED' },
            cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          },
        })),
      });

      // 1. Initial compile with pressOversizePerSideMm = 10 -> 50 items with widthMm = 920
      const res10: any = await p1Service.compileAndSyncStudioOrder(
        'ord-p1-50',
        { studioDraft: make50Draft(10, 400) as any, expectedRevision: 0, allowExperimentalMaterials: true },
        { userId: 'u-mgr', role: 'MANAGER' },
      );
      expect(res10.createdItemsCount).toBe(50);
      expect(res10.items).toHaveLength(50);
      expect(res10.items.every((it: any) => it.widthMm === 920)).toBe(true);
      const initialBarcodes = res10.items.map((it: any) => it.barcode);

      // 2. Unrelated standard edit (ribSpacingMm 400 -> 250) -> 0 recreated items, all 50 barcodes preserved
      const resUnrelated: any = await p1Service.compileAndSyncStudioOrder(
        'ord-p1-50',
        { studioDraft: make50Draft(10, 250) as any, expectedRevision: 1, allowExperimentalMaterials: true },
        { userId: 'u-mgr', role: 'MANAGER' },
      );
      expect(resUnrelated.createdItemsCount).toBe(0);
      expect(resUnrelated.items).toHaveLength(50);
      expect(resUnrelated.items.map((it: any) => it.barcode)).toEqual(initialBarcodes);

      // 3. Project default pressOversizePerSideMm 10 -> 15mm -> all 50 doors update to widthMm = 930
      const res15: any = await p1Service.compileAndSyncStudioOrder(
        'ord-p1-50',
        { studioDraft: make50Draft(15, 250) as any, expectedRevision: 2, allowExperimentalMaterials: true },
        { userId: 'u-mgr', role: 'MANAGER' },
      );
      expect(res15.createdItemsCount).toBe(50);
      expect(res15.items).toHaveLength(50);
      expect(res15.items.every((it: any) => it.widthMm === 930)).toBe(true);
    });

    it('creates a unique BOM code when an orphaned BOM-${orderCode} already exists in BillOfMaterials', async () => {
      const createdBoms: Array<{ code: string }> = [];
      const mockTx: any = {
        customer: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'cust-1',
            firstName: 'علی',
            lastName: 'رضایی',
            phones: [{ phone: '09123456789' }],
            address: null,
          }),
        },
        workstation: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        productionOrder: {
          findMany: jest.fn().mockResolvedValue([]),
          create: jest.fn().mockImplementation(async ({ data }) => ({
            id: 'ord-new-1',
            code: data.code,
            bomId: data.bomId,
            status: data.status,
            customRoute: data.customRoute ?? [],
            targetQuantity: data.targetQuantity,
            warehouseId: data.warehouseId ?? null,
            initialMaterials: data.initialMaterials,
            intakeStage: data.intakeStage,
          })),
        },
        product: {
          create: jest.fn().mockResolvedValue({ id: 'prod-auto-1' }),
        },
        billOfMaterials: {
          findUnique: jest.fn().mockResolvedValue({ id: 'bom-orphan-1' }),
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(async ({ data }) => {
            createdBoms.push({ code: data.code });
            return { id: 'bom-new-1', code: data.code, productId: data.productId };
          }),
        },
        staffNotification: {
          createMany: jest.fn(),
          updateMany: jest.fn(),
        },
      };
      const mockPrisma: any = {
        ...mockTx,
        productionOrder: {
          ...mockTx.productionOrder,
          findUnique: jest.fn().mockResolvedValue(null),
        },
        $transaction: jest.fn((cb: any) => cb(mockTx)),
      };

      const bomService = new WoodIndustryService(
        mockPrisma,
        {} as any,
        { broadcast: jest.fn() } as any,
        {} as any,
      );

      const created = await bomService.createWoodProductionOrder({
        projectOrigin: 'DIRECT',
        customerId: 'cust-1',
        customerName: 'علی رضایی',
        customerPhone: '09123456789',
        projectTitle: 'پروژه تست BOM یتیم',
        targetQuantity: 1,
        isProforma: true,
        initialMaterials: {
          productType: 'CABINET',
          technicalReadinessStatus: 'NEEDS_MEASUREMENT',
        },
      } as any);

      expect(created.id).toBe('ord-new-1');
      expect(mockTx.billOfMaterials.findUnique).toHaveBeenCalledWith({
        where: { code: `BOM-${created.code}` },
        select: { id: true },
      });
      expect(createdBoms).toHaveLength(1);
      expect(createdBoms[0]!.code).toMatch(new RegExp(`^BOM-${created.code}-[A-F0-9]{6}$`));
    });
  });
});
