import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { jalaliYearOf } from '../common/ticket-number';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { RepairsService } from './repairs.service';

describe('RepairsService', () => {
  let service: RepairsService;

  const mockCustomer = {
    id: 'cust-1',
    firstName: 'محمد',
    lastName: 'کاظمی',
    searchName: 'محمد کاظمی',
  };

  const mockProductSparePart = {
    id: 'part-blade-1',
    sku: 'SAW-BLADE-300',
    name: 'تیغ اره الماسه ۳۰ سانتی',
    unit: 'عدد',
  };

  const mockRepairOrder = {
    id: 'rep-1',
    orderNumber: `REP-${jalaliYearOf()}-0001`,
    customerId: 'cust-1',
    deviceType: 'اره فارسی‌بر کشویی',
    brandAndModel: 'بوش GCM 12 GDL',
    serialNumber: 'SN-998822',
    accessories: 'کابل، تیغه فرسوده',
    customerProblem: 'موتور روشن می‌شود ولی لرزش شدید دارد',
    status: 'RECEIVED',
    laborCost: 5000000,
    partsCost: 0,
    discountAmount: 0,
    totalAmount: 5000000,
    depositPaid: 1000000,
    balanceDue: 4000000,
    isUnderWarranty: false,
    repairItems: [],
  };

  const mockModels: any = {
    customer: {
      findUnique: jest.fn().mockResolvedValue(mockCustomer),
    },
    product: {
      findUnique: jest.fn().mockResolvedValue(mockProductSparePart),
    },
    location: {
      findFirst: jest.fn().mockResolvedValue({ id: 'loc-spare-1' }),
    },
    inventory: {
      findFirst: jest.fn().mockResolvedValue({ locationId: 'loc-spare-1' }),
    },
    inventoryLog: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    repairOrder: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'rep-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(mockRepairOrder),
      update: jest.fn().mockImplementation((args) => Promise.resolve({ ...mockRepairOrder, ...args.data })),
    },
    repairItem: {
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'item-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({ id: 'item-1' }),
    },
  };
  const mockPrisma: any = {
    ...mockModels,
    $transaction: jest.fn((fn: (tx: typeof mockModels) => unknown) => fn(mockModels)),
  };
  const mockInventoryOp = {
    execute: jest.fn().mockResolvedValue({ inventoryLogId: 'log-1' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RepairsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: InventoryOperationService, useValue: mockInventoryOp },
      ],
    }).compile();

    service = module.get<RepairsService>(RepairsService);
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((fn: (tx: typeof mockModels) => unknown) => fn(mockModels));
    mockModels.customer.findUnique.mockResolvedValue(mockCustomer);
    mockModels.product.findUnique.mockResolvedValue(mockProductSparePart);
    mockModels.location.findFirst.mockResolvedValue({ id: 'loc-spare-1' });
    mockModels.inventory.findFirst.mockResolvedValue({ locationId: 'loc-spare-1' });
    mockModels.inventoryLog.findFirst.mockResolvedValue(null);
    mockModels.repairOrder.findMany.mockResolvedValue([]);
    mockModels.repairOrder.create.mockImplementation((args: any) => Promise.resolve({ id: 'rep-1', ...args.data }));
    mockModels.repairOrder.update.mockImplementation((args: any) => Promise.resolve({ ...mockRepairOrder, ...args.data }));
    mockInventoryOp.execute.mockResolvedValue({ inventoryLogId: 'log-1' });
  });

  it('باید برگه پذیرش جدید با شماره خودکار سال جاری شمسی ثبت کند و هنگام تداخل P2002 دوباره تلاش کند', async () => {
    const year = jalaliYearOf();
    mockModels.repairOrder.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ orderNumber: `REP-${year}-0001` }]);
    mockModels.repairOrder.create
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockImplementationOnce((args: any) => Promise.resolve({ id: 'rep-1', ...args.data }));

    const order = await service.createRepairOrder({
      customerId: 'cust-1',
      deviceType: 'اره فارسی‌بر کشویی',
      brandAndModel: 'بوش GCM 12 GDL',
      serialNumber: 'SN-998822',
      customerProblem: 'موتور روشن می‌شود ولی لرزش شدید دارد',
      laborCost: 5000000,
      depositPaid: 1000000,
    });

    expect(order.orderNumber).toBe(`REP-${year}-0002`);
    expect(order.status).toBe('RECEIVED');
    expect(order.totalAmount).toBe(5000000);
    expect(order.balanceDue).toBe(4000000);
    expect(mockModels.repairOrder.create).toHaveBeenCalledTimes(2);
  });

  it('باید قطعه یدکی مصرفی را در تراکنش به فاکتور تعمیر اضافه، از انبار کسر و مبالغ را به‌روز کند', async () => {
    mockModels.repairOrder.findUnique.mockResolvedValue(mockRepairOrder);
    mockModels.repairItem.findMany.mockResolvedValue([
      {
        id: 'item-1',
        repairOrderId: 'rep-1',
        productId: 'part-blade-1',
        quantity: 1,
        unitPrice: 8000000,
        totalPrice: 8000000,
      },
    ]);

    const updated = await service.addRepairItem(
      'rep-1',
      {
        productId: 'part-blade-1',
        quantity: 1,
        unitPrice: 8000000,
      },
      'tech-1',
    );

    expect(mockInventoryOp.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'OUT',
        productId: 'part-blade-1',
        locationId: 'loc-spare-1',
        quantity: 1,
        userId: 'tech-1',
      }),
      expect.anything(),
    );
    expect(updated.partsCost).toBe(8000000);
    // مبلغ کل = اجرت ۵ میلیون + قطعات ۸ میلیون = ۱۳ میلیون
    expect(updated.totalAmount).toBe(13000000);
    // مانده = ۱۳ میلیون منهای ۱ میلیون بیعانه = ۱۲ میلیون
    expect(updated.balanceDue).toBe(12000000);
  });

  it('اگر قفسه یا موجودی معتبری برای قطعه یدکی نباشد با خطای ۴۰۰ واضح رد می‌شود', async () => {
    mockModels.repairOrder.findUnique.mockResolvedValue(mockRepairOrder);
    mockModels.inventory.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.addRepairItem('rep-1', {
        productId: 'part-blade-1',
        quantity: 1,
        unitPrice: 8000000,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockModels.repairItem.create).not.toHaveBeenCalled();
  });

  it('باید هنگام حذف قطعه یدکی، موجودی را به انبار برگرداند و جمع فاکتور را اصلاح کند', async () => {
    mockModels.repairItem.findUnique.mockResolvedValue({
      id: 'item-1',
      repairOrderId: 'rep-1',
      productId: 'part-blade-1',
      quantity: 2,
      unitPrice: 1000000,
      totalPrice: 2000000,
    });
    mockModels.repairOrder.findUnique.mockResolvedValue(mockRepairOrder);
    mockModels.inventoryLog.findFirst.mockResolvedValue({ locationId: 'loc-spare-1' });
    mockModels.repairItem.findMany.mockResolvedValue([]);

    const updated = await service.removeRepairItem('rep-1', 'item-1', 'tech-1');

    expect(mockInventoryOp.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RETURN',
        productId: 'part-blade-1',
        locationId: 'loc-spare-1',
        quantity: 2,
        userId: 'tech-1',
      }),
      expect.anything(),
    );
    expect(updated.partsCost).toBe(0);
    expect(updated.totalAmount).toBe(5000000);
  });

  it('باید چرخه وضعیت تعمیرگاه را از پذیرش تا تحویل تغییر دهد', async () => {
    mockModels.repairOrder.findUnique.mockResolvedValue(mockRepairOrder);

    const readyOrder = await service.updateRepairStatus('rep-1', {
      status: 'READY',
      technicalReport: 'بلبرینگ‌های شفت اصلی تعویض و تیغ اره تراز شد',
    });

    expect(readyOrder.status).toBe('READY');
  });
});
