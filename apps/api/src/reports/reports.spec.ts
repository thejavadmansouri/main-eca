import { StreamableFile } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';

import { ROLES_KEY } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../sales/ledger.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

describe('ReportsService & ReportsController', () => {
  let service: ReportsService;
  let controller: ReportsController;
  let prisma: any;
  let ledger: any;

  beforeEach(async () => {
    prisma = {
      saleInvoice: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { subtotal: 0, discount: 0, total: 0, profit: 0, financeCharge: 0 },
          _avg: { total: 0 },
          _count: 0,
        }),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      saleReturn: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { refundAmount: 0 },
          _count: 0,
        }),
      },
      cheque: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      payment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      receiptPayment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      customer: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    ledger = {
      debtors: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
      receivablesSummary: jest.fn().mockResolvedValue({
        customerCount: 0,
        totalDue: 0,
        current: 0,
        dueToday: 0,
        overdue: 0,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        ReportsService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
      ],
    }).compile();

    service = module.get(ReportsService);
    controller = module.get(ReportsController);
  });

  it('#51 & #55: format=excel returns StreamableFile without res.send and uses EXPORT_LIMIT=10000', async () => {
    const res: any = {
      setHeader: jest.fn(),
      send: jest.fn(),
    };

    const result = await controller.periodicSales(
      { format: 'excel', limit: 50000 },
      res,
    );

    expect(result).toBeInstanceOf(StreamableFile);
    expect(res.send).not.toHaveBeenCalled();
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(prisma.saleInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10_000 }),
    );
  });

  it('#55: regular API query still caps limit at 200', async () => {
    const res: any = { setHeader: jest.fn(), send: jest.fn() };
    await controller.periodicSales({ limit: 5000 }, res);

    expect(prisma.saleInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 200 }),
    );
  });

  it('#56: periodicProfit & salesByCategory include non-CANCELLED (OPEN) invoices', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([]) // periodicProfit product rows
      .mockResolvedValueOnce([{ count: 0n }]) // periodicProfit count
      .mockResolvedValueOnce([]); // salesByCategory rows

    await service.periodicProfit({});
    await service.salesByCategory({});

    const sqlCalls = prisma.$queryRaw.mock.calls.map((c: any) =>
      c[0].join('?'),
    );
    expect(sqlCalls[0]).toContain(`si."status" <> 'CANCELLED'`);
    expect(sqlCalls[0]).not.toContain(`si."status" = 'CONFIRMED'`);
    expect(sqlCalls[1]).toContain(`si."status" <> 'CANCELLED'`);
    expect(sqlCalls[2]).toContain(`si."status" <> 'CANCELLED'`);
    expect(sqlCalls[2]).not.toContain(`si."status" = 'CONFIRMED'`);
  });

  it('#57: cheques() includes Cheque.amount for manual cheques in rows and summary', async () => {
    prisma.cheque.findMany.mockResolvedValueOnce([
      {
        id: 'ch-manual',
        number: '111222',
        bankName: 'ملی',
        holderName: 'شرکت الف',
        amount: 45_000_000,
        dueDate: new Date('2026-12-20T00:00:00Z'),
        status: 'IN_HAND',
        chequeType: 'RECEIVABLE',
        targetAccountId: null,
        customerId: null,
        payment: null,
        receiptPayment: null,
        counterpartyCustomer: null,
        counterpartySupplier: null,
      },
      {
        id: 'ch-sale',
        number: '333444',
        bankName: 'ملت',
        holderName: null,
        amount: null,
        dueDate: new Date('2026-12-21T00:00:00Z'),
        status: 'DEPOSITED',
        chequeType: 'RECEIVABLE',
        targetAccountId: 'acc-1',
        customerId: null,
        payment: {
          amount: 15_000_000,
          invoice: {
            number: 101,
            customer: { firstName: 'رضا', lastName: 'رضایی' },
          },
        },
        receiptPayment: null,
        counterpartyCustomer: null,
        counterpartySupplier: null,
      },
    ]);
    prisma.cheque.count.mockResolvedValueOnce(2);
    prisma.payment.aggregate.mockResolvedValueOnce({
      _sum: { amount: 15_000_000 },
    });
    prisma.receiptPayment.aggregate.mockResolvedValueOnce({
      _sum: { amount: 0 },
    });
    prisma.cheque.aggregate.mockResolvedValueOnce({
      _sum: { amount: 45_000_000 },
    });

    const out = await service.cheques({});

    expect(out.summary.totalCount).toBe(2);
    expect(out.summary.totalAmount).toBe(60_000_000);
    expect(out.cheques.data).toEqual([
      expect.objectContaining({
        id: 'ch-manual',
        amount: 45_000_000,
        source: 'TREASURY',
      }),
      expect.objectContaining({
        id: 'ch-sale',
        amount: 15_000_000,
        source: 'INVOICE',
      }),
    ]);
  });

  it('فیلترهای عددی گزارش سود، بدهکاران، موجودی زیر حد و قیمت‌های مشکوک را اعمال می‌کند', async () => {
    const flattenCall = (call: any[]): string => {
      const [strings, ...values] = call;
      const flattenVal = (v: any): string => {
        if (v && typeof v === 'object' && Array.isArray(v.strings)) {
          let s = '';
          for (let i = 0; i < v.strings.length; i++) {
            s += v.strings[i];
            if (i < (v.values?.length ?? 0)) s += flattenVal(v.values[i]);
          }
          return s;
        }
        return `?(${String(v)})`;
      };
      let out = '';
      for (let i = 0; i < strings.length; i++) {
        out += strings[i];
        if (i < values.length) out += flattenVal(values[i]);
      }
      return out;
    };

    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.periodicProfit({
      minProfit: 100_000,
      maxProfit: 900_000,
      minMargin: 10,
      maxMargin: 50,
    });
    const profitSql = flattenCall(prisma.$queryRaw.mock.calls[0]);
    expect(profitSql).toContain('HAVING');
    expect(profitSql).toContain('>=');
    expect(profitSql).toContain('<=');
    expect(profitSql).toContain('100000');
    expect(profitSql).toContain('900000');

    ledger.debtors.mockResolvedValueOnce({
      data: [
        { id: 'c1', fullName: 'الف', phone: null, totalDue: 500_000, current: 500_000, dueToday: 0, overdue: 0, nextDueDate: null, creditLimit: null },
        { id: 'c2', fullName: 'ب', phone: null, totalDue: 5_000_000, current: 0, dueToday: 0, overdue: 5_000_000, nextDueDate: null, creditLimit: null },
      ],
      meta: { total: 2, page: 1, limit: 200, lastPage: 1 },
    });
    const debtorsOut = await service.debtors({ minDebt: 1_000_000, overdueOnly: true });
    expect(debtorsOut.debtors.data).toHaveLength(1);
    expect(debtorsOut.debtors.data[0].customerId).toBe('c2');

    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.lowStock({ minShortage: 5 });
    const lowStockSql = flattenCall(prisma.$queryRaw.mock.calls[2]);
    expect(lowStockSql).toContain('p."minStock" - COALESCE(SUM(i."quantity"),0)');
    expect(lowStockSql).toContain('5');

    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.suspiciousPrices({ minRatio: 8, maxRatio: 12 });
    const suspSql = flattenCall(prisma.$queryRaw.mock.calls[4]);
    expect(suspSql).toContain('l."purchasePrice"::numeric / l."salePrice"');
    expect(suspSql).toContain('8');
    expect(suspSql).toContain('12');
  });

  it('مرزهای برابری فیلتر بدهکاران (minDebt=totalDue، overdueOnly=false) و سطح دسترسی ADMIN/MANAGER کنترلر گزارش‌ها را رعایت می‌کند', async () => {
    ledger.debtors.mockResolvedValueOnce({
      data: [
        { id: 'c1', fullName: 'الف', phone: null, totalDue: 1_000_000, current: 1_000_000, dueToday: 0, overdue: 0, nextDueDate: null, creditLimit: null },
        { id: 'c2', fullName: 'ب', phone: null, totalDue: 999_999, current: 0, dueToday: 0, overdue: 999_999, nextDueDate: null, creditLimit: null },
      ],
      meta: { total: 2, page: 1, limit: 200, lastPage: 1 },
    });

    const out = await service.debtors({ minDebt: '1000000', overdueOnly: 'false' });
    expect(out.debtors.data).toHaveLength(1);
    expect(out.debtors.data[0].customerId).toBe('c1');

    // Invalid/empty numeric filters are ignored safely
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.periodicProfit({ minProfit: '', maxProfit: 'not-a-number' });
    const sqlStr = prisma.$queryRaw.mock.calls[0][0].join('?');
    expect(sqlStr).not.toContain('HAVING');

    const reflector = new Reflector();
    for (const method of [
      ReportsController.prototype.periodicProfit,
      ReportsController.prototype.debtors,
      ReportsController.prototype.lowStock,
      ReportsController.prototype.suspiciousPrices,
    ]) {
      const roles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [method, ReportsController]);
      expect(roles).toEqual([Role.ADMIN, Role.MANAGER]);
    }
  });

  it('مرجوعی اعتباری را در همان بازه و بین‌دوره‌ای دوبار از فروش کم نمی‌کند (باگ ۱)', async () => {
    // سناریو ۱: فاکتور ۱۰ میلیون (با کسر ۲ میلیون مرجوعی اعتباری total=8M شده) + ۲ میلیون مرجوعی در همین ماه
    prisma.saleInvoice.aggregate.mockResolvedValueOnce({
      _sum: { subtotal: 10_000_000, discount: 0, financeCharge: 0, total: 8_000_000 },
      _avg: { total: 8_000_000 },
      _count: 1,
    });
    prisma.saleReturn.aggregate.mockResolvedValueOnce({
      _sum: { refundAmount: 2_000_000 },
      _count: 1,
    });
    prisma.saleInvoice.count.mockResolvedValueOnce(1);
    prisma.saleInvoice.findMany.mockResolvedValueOnce([
      {
        id: 'inv-1',
        number: 'INV-1',
        createdAt: new Date(),
        subtotal: 10_000_000,
        discount: 0,
        financeCharge: 0,
        total: 8_000_000,
        customer: null,
        user: null,
        _count: { lines: 1 },
      },
    ]);
    prisma.$queryRaw.mockResolvedValueOnce([]);

    const samePeriod = await service.periodicSales({});
    expect(samePeriod.summary.totalAmount).toBe(10_000_000);
    expect(samePeriod.summary.returnsAmount).toBe(2_000_000);
    expect(samePeriod.summary.netAmount).toBe(8_000_000);
    expect(samePeriod.summary.averageInvoiceAmount).toBe(10_000_000);
    expect(samePeriod.invoices.data[0].amount).toBe(10_000_000);

    // بررسی فرمول نمودار روزانه
    const chartSql = prisma.$queryRaw.mock.calls[0][0].join('?');
    expect(chartSql).toContain('SUM("subtotal" - "discount" + "financeCharge")');

    // سناریو ۲: مرجوعی اعتباری در ماه بعد — ماه اول ۱۰ میلیون، ماه دوم ۲- میلیون، مجموع ۸ میلیون
    prisma.saleInvoice.aggregate.mockResolvedValueOnce({
      _sum: { subtotal: 10_000_000, discount: 0, financeCharge: 0, total: 8_000_000 },
      _avg: { total: 8_000_000 },
      _count: 1,
    });
    prisma.saleReturn.aggregate.mockResolvedValueOnce({
      _sum: { refundAmount: 0 },
      _count: 0,
    });
    prisma.saleInvoice.count.mockResolvedValueOnce(1);
    prisma.saleInvoice.findMany.mockResolvedValueOnce([]);
    prisma.$queryRaw.mockResolvedValueOnce([]);
    const month1 = await service.periodicSales({});
    expect(month1.summary.netAmount).toBe(10_000_000);

    prisma.saleInvoice.aggregate.mockResolvedValueOnce({
      _sum: { subtotal: 0, discount: 0, financeCharge: 0, total: 0 },
      _avg: { total: 0 },
      _count: 0,
    });
    prisma.saleReturn.aggregate.mockResolvedValueOnce({
      _sum: { refundAmount: 2_000_000 },
      _count: 1,
    });
    prisma.saleInvoice.count.mockResolvedValueOnce(0);
    prisma.saleInvoice.findMany.mockResolvedValueOnce([]);
    prisma.$queryRaw.mockResolvedValueOnce([]);
    const month2 = await service.periodicSales({});
    expect(month2.summary.netAmount).toBe(-2_000_000);
    expect(month1.summary.netAmount + month2.summary.netAmount).toBe(8_000_000);
  });

  it('فاکتورهای باطل‌شده را از گزارش پرفروش/راکد حذف و فروشندگان دارای فروش جاری یا صرفاً مرجوعی و جست‌وجوی کسری را پشتیبانی می‌کند (باگ‌های ۲۸، ۲۹ و ۳۰)', async () => {
    const flattenCall = (call: any[]): string => {
      const [strings, ...values] = call;
      const flattenVal = (v: any): string => {
        if (v && typeof v === 'object' && Array.isArray(v.strings)) {
          let s = '';
          for (let i = 0; i < v.strings.length; i++) {
            s += v.strings[i];
            if (i < (v.values?.length ?? 0)) s += flattenVal(v.values[i]);
          }
          return s;
        }
        return `?(${String(v)})`;
      };
      let out = '';
      for (let i = 0; i < strings.length; i++) {
        out += strings[i];
        if (i < values.length) out += flattenVal(values[i]);
      }
      return out;
    };

    // ۱. پرفروش‌ها و راکدها (باگ ۲۸)
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.productPerformance({});
    const topSql = flattenCall(prisma.$queryRaw.mock.calls[0]);
    const topCountSql = flattenCall(prisma.$queryRaw.mock.calls[1]);
    expect(topSql).toContain(`LEFT JOIN "SaleInvoice" si ON si."id" = l."invoiceId"`);
    expect(topSql).toContain(`(l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')`);
    expect(topCountSql).toContain(`(l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')`);

    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.productPerformance({ type: 'STAGNANT' });
    const stagSql = flattenCall(prisma.$queryRaw.mock.calls[2]);
    expect(stagSql).toContain(`(l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')`);
    expect(stagSql).toContain(`(l2."invoiceId" IS NULL OR si2."status" <> 'CANCELLED')`);

    // ۲. عملکرد فروشندگان (باگ ۲۹: شمول OPEN و فروشنده دارای مرجوعی بدون فروش در بازه + فروش ناخالص یکسان)
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          sellerId: 'u-ret-only',
          sellerName: 'فروشنده مرجوعی',
          invoices: 0n,
          amount: 0n,
          profit: 0n,
          cancelled: 0n,
          returnsAmount: 10_000_000n,
          returnsCount: 1n,
        },
      ])
      .mockResolvedValueOnce([{ count: 1n }]);
    const sellers = await service.sellerPerformance({});
    const sellerSql = flattenCall(prisma.$queryRaw.mock.calls[4]);
    expect(sellerSql).toContain(`si."status" <> 'CANCELLED'`);
    expect(sellerSql).not.toContain(`si."status" = 'CONFIRMED'`);
    expect(sellerSql).toContain(`si."subtotal" - si."discount" + si."financeCharge"`);
    expect(sellerSql).toContain('UNION');
    expect(sellers.sellers.data[0]).toMatchObject({
      sellerId: 'u-ret-only',
      returnsAmount: 10_000_000,
      netSalesAmount: -10_000_000,
    });
    expect(sellers.sellers.meta.total).toBe(1);

    // ۳. جست‌وجوی کسری روی کل دیتابیس (باگ ۳۰)
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.lowStock({ search: 'ام‌دی‌اف', page: 2, limit: 50 });
    const lowSql = flattenCall(prisma.$queryRaw.mock.calls[6]);
    expect(lowSql).toContain('ILIKE');
    expect(lowSql).toContain('%ام‌دی‌اف%');
  });
});
