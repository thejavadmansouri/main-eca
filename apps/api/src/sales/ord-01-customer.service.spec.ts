import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';
import { LedgerService } from './ledger.service';
import { CustomerCategoriesService } from './customer-categories.service';
import { Prisma } from '@prisma/client';

describe('ORD-01: CustomersService - Person Search, Normalization & Conflict Handling', () => {
  let service: CustomersService;

  const mockPrisma = {
    customer: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    customerPhone: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    customerLedger: {
      groupBy: jest.fn().mockResolvedValue([]),
    },
    saleInvoice: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { total: 0 } }),
    },
  };

  const mockLedger = {
    getBulkBalances: jest.fn().mockResolvedValue(new Map()),
    summary: jest.fn().mockResolvedValue({ totalDue: 0 }),
  };
  const mockCategories = {
    assertActive: jest.fn().mockResolvedValue({ id: 'cat-1' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LedgerService, useValue: mockLedger },
        { provide: CustomerCategoriesService, useValue: mockCategories },
      ],
    }).compile();

    service = module.get<CustomersService>(CustomersService);
    jest.clearAllMocks();
    mockPrisma.customer.count.mockResolvedValue(1);
    mockPrisma.customerPhone.findMany.mockResolvedValue([]);
    mockLedger.getBulkBalances.mockResolvedValue(new Map());
  });

  describe('search & phone normalization', () => {
    it('باید جست‌وجوی شماره را با ارقام فارسی (۰۹۱۲...) به صورت نرمال جستجو کند', async () => {
      mockPrisma.customer.findMany.mockResolvedValueOnce([
        {
          id: 'cust-1',
          firstName: 'مسعود',
          lastName: 'احمدی',
          phones: [{ phone: '09121234567' }],
        },
      ]);

      const result = await service.search('۰۹۱۲۱۲۳۴۵۶۷');

      expect(mockPrisma.customer.findMany).toHaveBeenCalled();
      const callArg = mockPrisma.customer.findMany.mock.calls[0][0];
      expect(JSON.stringify(callArg)).toContain('09121234567');
      expect(result.data).toHaveLength(1);
    });

    it('باید فرمت بین‌المللی +98912 را به صورت معادل 0912 جستجو کند', async () => {
      mockPrisma.customer.findMany.mockResolvedValueOnce([
        {
          id: 'cust-1',
          firstName: 'مسعود',
          lastName: 'احمدی',
          phones: [{ phone: '09121234567' }],
        },
      ]);

      const result = await service.search('+989121234567');

      expect(mockPrisma.customer.findMany).toHaveBeenCalled();
      const callArg = mockPrisma.customer.findMany.mock.calls[0][0];
      expect(JSON.stringify(callArg)).toContain('09121234567');
      expect(result.data).toHaveLength(1);
    });

    it('باید حروف عربی/فارسی (ي/ی، ك/ک) را در جستجو نرمال‌سازی کند', async () => {
      mockPrisma.customer.findMany.mockResolvedValueOnce([
        {
          id: 'cust-2',
          firstName: 'علي',
          lastName: 'رضايي',
          phones: [{ phone: '09121112233' }],
        },
      ]);

      const result = await service.search('علي رضايي');

      expect(mockPrisma.customer.findMany).toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
    });
  });

  describe('lookupIdentity', () => {
    it('اگر شماره تلفن در سامانه موجود باشد، رکورد دقیق (exactMatch) را برگرداند', async () => {
      mockPrisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09121234567',
        customer: {
          id: 'cust-1',
          firstName: 'مسعود',
          lastName: 'احمدی',
          phones: [{ phone: '09121234567' }],
        },
      });

      const res = await service.lookupIdentity('۰۹۱۲۱۲۳۴۵۶۷');

      expect(res.exactMatch).toBeDefined();
      expect(res.exactMatch?.id).toBe('cust-1');
      expect(res.exactMatch?.firstName).toBe('مسعود');
    });

    it('تشابه نام باید صرفاً هشدار بررسی باشد و پرونده‌ها جدا بمانند', async () => {
      mockPrisma.customerPhone.findFirst.mockResolvedValueOnce(null); // phone not found
      mockPrisma.customer.findMany.mockResolvedValueOnce([
        {
          id: 'cust-10',
          firstName: 'علی',
          lastName: 'رضایی',
          phones: [{ phone: '09120000001' }],
        },
      ]);

      // Salesperson is typing "علی رضایی" with a new phone
      const res = await service.lookupIdentity('09120000002', 'علی رضایی');

      expect(res.exactMatch).toBeNull();
      expect(res.similarCustomers).toHaveLength(1);
      expect(res.similarCustomers[0].id).toBe('cust-10');
    });
  });

  describe('Concurrent Duplicate Phone Handling', () => {
    it('در صورت ثبت همزمان شماره تکراری، خطای PHONE_ALREADY_USED همراه مشخصات پرونده پرتاب شود', async () => {
      mockPrisma.customerPhone.findMany.mockResolvedValueOnce([]); // assertPhonesFree passes (race condition window)

      const prismaError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: { target: ['phone'] },
      });

      mockPrisma.customer.create.mockRejectedValueOnce(prismaError);

      mockPrisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09121234567',
        customerId: 'existing-cust-id',
        customer: {
          id: 'existing-cust-id',
          firstName: 'مسعود',
          lastName: 'احمدی',
        },
      });

      await expect(
        service.create({
          firstName: 'مسعود',
          lastName: 'احمدی ۲',
          phones: [{ phone: '09121234567', isPrimary: true }],
        }),
      ).rejects.toThrow(BadRequestException);

      mockPrisma.customerPhone.findMany.mockResolvedValueOnce([]);
      mockPrisma.customer.create.mockRejectedValueOnce(prismaError);
      mockPrisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09121234567',
        customerId: 'existing-cust-id',
        customer: {
          id: 'existing-cust-id',
          firstName: 'مسعود',
          lastName: 'احمدی',
        },
      });

      try {
        await service.create({
          firstName: 'مسعود',
          lastName: 'احمدی ۲',
          phones: [{ phone: '09121234567', isPrimary: true }],
        });
      } catch (e: any) {
        expect(e).toBeInstanceOf(BadRequestException);
        const resp = e.getResponse();
        expect(resp.error).toBe('PHONE_ALREADY_USED');
        expect(resp.customerId).toBe('existing-cust-id');
        expect(resp.customerName).toBe('مسعود احمدی');
      }
    });
  });

  describe('findOne salePrice fallback', () => {
    it('maps productionOrders and referredOrders totalCost using salePrice ?? totalCost', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({
        id: 'cust-1',
        firstName: 'مسعود',
        lastName: 'احمدی',
        phones: [],
        productionOrders: [
          { id: 'o-new', code: '59C001', salePrice: 75_000_000, totalCost: 40_000_000 },
          { id: 'o-legacy', code: 'WOOD-1404-0001', salePrice: null, totalCost: 30_000_000 },
        ],
        referredOrders: [
          { id: 'r-new', code: '59D002', salePrice: 55_000_000, totalCost: 0 },
        ],
        invoices: [],
      });

      const dossier = await service.findOne('cust-1');
      expect(dossier.productionOrders[0].totalCost).toBe(75_000_000);
      expect(dossier.productionOrders[0].salePrice).toBe(75_000_000);
      expect(dossier.productionOrders[1].totalCost).toBe(30_000_000);
      expect(dossier.referredOrders[0].totalCost).toBe(55_000_000);
    });
  });

  describe('Contacts Hub segmentation & hubStats', () => {
    it('filters WHOLESALE and RETAIL segments via AND without clobbering q OR filter', async () => {
      mockPrisma.customer.findMany.mockResolvedValueOnce([]);
      await service.search('مسعود', 1, 50, 'name', undefined, false, 'WHOLESALE');

      const wholesaleWhere = mockPrisma.customer.findMany.mock.calls[0][0].where;
      expect(wholesaleWhere.AND).toHaveLength(2);
      expect(JSON.stringify(wholesaleWhere.AND[0])).toContain('500000000');
      expect(JSON.stringify(wholesaleWhere.AND[1])).toContain('مسعود');

      mockPrisma.customer.findMany.mockResolvedValueOnce([]);
      await service.search(undefined, 1, 50, 'name', undefined, false, 'RETAIL');

      const retailWhere = mockPrisma.customer.findMany.mock.calls[1][0].where;
      expect(retailWhere.AND).toHaveLength(1);
      expect(retailWhere.AND[0]).toHaveProperty('NOT');
    });

    it('hubStats partitions retail vs wholesale accurately and ignores negative credit balances in debt totals', async () => {
      mockPrisma.customer.findMany.mockResolvedValueOnce([
        { id: 'r1', creditLimit: 0, category: { name: 'عادی' } },
        { id: 'r2', creditLimit: 10_000_000, category: null },
        { id: 'w1', creditLimit: 200_000_000, category: { name: 'مشتری عمده' } },
        { id: 'w2', creditLimit: 600_000_000, category: null },
      ]);
      mockPrisma.customerLedger.groupBy.mockResolvedValueOnce([
        { customerId: 'r1', _sum: { amount: 6_000_000 } },
        { customerId: 'r2', _sum: { amount: -1_500_000 } },
        { customerId: 'w1', _sum: { amount: 25_000_000 } },
        { customerId: 'w2', _sum: { amount: -5_000_000 } },
      ]);

      const stats = await service.hubStats();

      expect(stats).toEqual({
        retailCount: 2,
        retailDebt: 6_000_000,
        retailDebtorCount: 1,
        wholesaleCount: 2,
        wholesaleDebt: 25_000_000,
        wholesaleDebtorCount: 1,
        wholesaleCredit: 800_000_000,
        totalActiveCount: 4,
      });
    });
  });
});
