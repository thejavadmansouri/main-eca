import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WoodIndustryService } from './wood-industry.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';

describe('ORD-01: WoodIndustryService - Client & Referrer Identity Intake', () => {
  let service: WoodIndustryService;

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ code: '1001' }]),
    $transaction: jest.fn(),
    warehouse: { findFirst: jest.fn().mockResolvedValue(null) },
    productionOrder: {
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    customer: {
      findUnique: jest.fn(),
    },
    workstation: { findMany: jest.fn().mockResolvedValue([{ code: "CNC" }, { code: "PAINT" }]) },
    product: {
      findFirst: jest.fn().mockResolvedValue({ id: 'prod-1', name: 'MDF Unit' }),
      create: jest.fn().mockResolvedValue({ id: 'prod-new' }),
    },
    billOfMaterials: {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: 'bom-1', code: 'BOM-1' }),
      create: jest.fn().mockResolvedValue({ id: 'bom-new', code: 'BOM-NEW' }),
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
    mockPrisma.$transaction.mockImplementation(callback => callback(mockPrisma));
  });

  describe('createWoodProductionOrder - ORD-01 Validation', () => {
    it('preserves the final day of Azar when saving a Persian due date', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({ id: 'cust-1', firstName: 'مسعود', lastName: 'احمدی', phones: [] });
      mockPrisma.productionOrder.create.mockImplementationOnce(async args => args.data);
      const order = await service.createWoodProductionOrder({ customerId: 'cust-1', dueDate: '۱۴۰۵/۰۹/۳۰' });
      expect(order.dueDate?.toISOString()).toBe('2026-12-21T12:00:00.000Z');
    });
    it('copies the selected formula product, station sequence and time into the draft', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({ id: 'cust-1', firstName: 'مسعود', lastName: 'احمدی', phones: [] });
      mockPrisma.billOfMaterials.findUnique.mockResolvedValueOnce({
        id: 'formula', productId: 'door', isActive: true, operations: [
          { workstation: { code: 'CNC', isActive: true }, durationMinutes: 12 },
          { workstation: { code: 'FINISHING', isActive: true }, durationMinutes: 8 },
        ],
      });
      mockPrisma.productionOrder.create.mockImplementationOnce(async args => args.data);
      const order = await service.createWoodProductionOrder({ customerId: 'cust-1', bomId: 'formula' });
      expect(order).toMatchObject({ status: 'DRAFT', bomId: 'formula', productId: 'door',
        currentStage: 'CNC', customRoute: ['CNC', 'PAINT'], estimatedMinutes: 20 });
      expect(mockPrisma.product.create).not.toHaveBeenCalled();
    });

    it('rejects a stale route before creating the order or its product', async () => {
      mockPrisma.billOfMaterials.findUnique.mockResolvedValueOnce({
        id: 'formula', productId: 'door', isActive: true,
        operations: [{ workstation: { code: 'CNC', isActive: true }, durationMinutes: 10 }],
      });
      await expect(service.createWoodProductionOrder({ customerId: 'cust-1', bomId: 'formula', customRoute: ['SAW'] })).rejects.toThrow('مسیر فرمول');
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
    it('saves an unrouted order and its pieces without assigning a station', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({ id: 'cust-1', firstName: 'مسعود', lastName: 'احمدی', phones: [] });
      mockPrisma.productionOrder.create.mockImplementationOnce(async args => args.data);
      const order = await service.createWoodProductionOrder({
        customerId: 'cust-1',
        initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
        cuttingRows: [{ partName: 'Part', materialType: 'MDF', lengthMm: 500, widthMm: 300, thicknessMm: 18, quantity: 1 }],
      });
      expect(order).toMatchObject({ status: 'DRAFT', customRoute: [], currentStage: null,
        cuttingListItems: { create: [{ currentStationCode: null, pieceStatuses: [{ currentStationCode: null }] }] } });
    });
    it('creates confirmed pieces with their measured dimensions and first station inside the order write', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({ id: 'cust-1', firstName: 'مسعود', lastName: 'احمدی', phones: [] });
      mockPrisma.productionOrder.create.mockImplementationOnce(async args => args.data);
      const order = await service.createWoodProductionOrder({
        customerId: 'cust-1',
        customRoute: ['CNC', 'FINISHING'], initialMaterials: { technicalReadinessStatus: 'COLLABORATOR_DIMENSIONS' },
        cuttingRows: [{ partName: 'درب', materialType: 'MDF', lengthMm: 710, widthMm: 325, thicknessMm: 18, quantity: 2, edgeW1: 'PVC', requiresCnc: true }],
      });
      const [part] = (order as any).cuttingListItems.create;
      expect(part).toMatchObject({
        barcode: `${order.code}-R01`,
        pieceStartSeq: 1,
        pieceEndSeq: 2,
        pieceBarcodes: [`${order.code}-001`, `${order.code}-002`],
        thicknessMm: 18,
        widthMm: 325,
        lengthMm: 710,
        currentStationCode: 'CNC',
        edgeW1: 'PVC',
        quantity: 2,
      });
      expect(part.pieceStatuses.map((piece: any) => [piece.pieceBarcode, piece.currentStationCode])).toEqual([
        [`${order.code}-001`, 'CNC'], [`${order.code}-002`, 'CNC'],
      ]);
    });
    it('باید ایجاد سفارش مستقیم (DIRECT) را با موفقیت انجام داده و معرف را خالی نگه دارد', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({
        id: 'cust-ahmadi',
        firstName: 'مسعود',
        lastName: 'احمدی',
        phones: [{ phone: '09121234567' }],
      });
      mockPrisma.productionOrder.create.mockImplementation((args) =>
        Promise.resolve({ id: 'po-1', ...args.data }),
      );

      const result = await service.createWoodProductionOrder({
        code: 'WOOD-ORD-101',
        projectOrigin: 'DIRECT',
        customerId: 'cust-ahmadi',
        customerName: 'مسعود احمدی',
        customerPhone: '09121234567',
        projectTitle: 'کابینت مدرن آشپزخانه',
        referrerId: 'some-referrer-id', // even if passed, must be cleared to null
      });

      expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            projectOrigin: 'DIRECT',
            customerId: 'cust-ahmadi',
            referrerId: null, // cleared
          }),
        }),
      );
      expect(result.referrerId).toBeNull();
    });

    it('باید ایجاد سفارش با معرفی همکار (COLLABORATOR_REFERRAL) را با احراز دو شخص مجزا ثبت کند', async () => {
      // First call for referrerRecord, second call for customerRecord
      mockPrisma.customer.findUnique
        .mockResolvedValueOnce({
          id: 'cust-rezaei',
          firstName: 'علی',
          lastName: 'رضایی',
          phones: [{ phone: '09121112233' }],
        })
        .mockResolvedValueOnce({
          id: 'cust-ahmadi',
          firstName: 'مسعود',
          lastName: 'احمدی',
          phones: [{ phone: '09121234567' }],
        });

      mockPrisma.productionOrder.create.mockImplementation((args) =>
        Promise.resolve({
          id: 'po-2',
          ...args.data,
          customer: { id: 'cust-ahmadi', firstName: 'مسعود', lastName: 'احمدی' },
          referrer: { id: 'cust-rezaei', firstName: 'علی', lastName: 'رضایی' },
        }),
      );

      const result = await service.createWoodProductionOrder({
        code: 'WOOD-ORD-102',
        projectOrigin: 'COLLABORATOR_REFERRAL',
        customerId: 'cust-ahmadi',
        referrerId: 'cust-rezaei',
        customerName: 'مسعود احمدی',
        projectTitle: 'پروژه معرفی‌شده احمدی توسط رضایی',
      });

      expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            projectOrigin: 'COLLABORATOR_REFERRAL',
            customerId: 'cust-ahmadi',
            referrerId: 'cust-rezaei',
          }),
        }),
      );
      expect(result.referrerId).toBe('cust-rezaei');
    });

    it('اگر معرفی همکار انتخاب شده باشد اما شناسه معرف خالی باشد، باید خطای فارسی مناسب بدهد', async () => {
      await expect(
        service.createWoodProductionOrder({
          code: 'WOOD-ORD-103',
          projectOrigin: 'COLLABORATOR_REFERRAL',
          customerId: 'cust-ahmadi',
          referrerId: '', // missing
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('اگر معرف همان مشتری نهایی باشد (یکسان بودن شناسه)، باید خطا بدهد', async () => {
      await expect(
        service.createWoodProductionOrder({
          code: 'WOOD-ORD-104',
          projectOrigin: 'COLLABORATOR_REFERRAL',
          customerId: 'cust-ahmadi',
          referrerId: 'cust-ahmadi', // same!
        }),
      ).rejects.toThrow('مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند');
    });

    it('اگر شناسه همکار معرف در دیتابیس وجود نداشته باشد، باید خطا بدهد', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce(null); // not found

      await expect(
        service.createWoodProductionOrder({
          code: 'WOOD-ORD-105',
          projectOrigin: 'COLLABORATOR_REFERRAL',
          customerId: 'cust-ahmadi',
          referrerId: 'non-existent-referrer',
        }),
      ).rejects.toThrow('همکار معرف انتخاب‌شده در سامانه یافت نشد');
    });
  });

  describe('Legacy Orders Compatibility', () => {
    it('سفارش‌های قدیمی بدون customerId و referrerId بدون خطا بازیابی می‌شوند', async () => {
      const mockLegacyOrder = {
        id: 'legacy-1',
        code: 'WOOD-LEGACY-01',
        customerName: 'مشتری قدیمی سال ۱۴۰۳',
        customerPhone: '09129999999',
        customerId: null,
        referrerId: null,
        projectOrigin: null,
        cuttingListItems: [],
        customer: null,
        referrer: null,
      };

      mockPrisma.productionOrder.findUnique.mockResolvedValueOnce(mockLegacyOrder);

      const order = await service.getOrderById('legacy-1');
      expect(order.id).toBe('legacy-1');
      expect(order.customerId).toBeNull();
      expect(order.referrerId).toBeNull();
      expect(order.customerName).toBe('مشتری قدیمی سال ۱۴۰۳');
    });
  });
});
