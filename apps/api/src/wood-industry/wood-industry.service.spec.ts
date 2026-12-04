import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { WoodIndustryService } from './wood-industry.service';
import { PostingService } from '../vouchers/posting.service';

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
});
