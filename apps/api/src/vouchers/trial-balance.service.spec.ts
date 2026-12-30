import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FixedAccount, VoucherSourceType } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { TrialBalanceService } from './trial-balance.service';

describe('TrialBalanceService', () => {
  let service: TrialBalanceService;

  const mockLines = [
    // سند ۱: فروش نقد و نسیه (تاریخ: 2026-01-10)
    // بدهکار: صندوق 50,000 | بدهکار: مشتری 150,000 | بستانکار: فروش 200,000
    {
      id: 'l1',
      account: FixedAccount.CASH,
      amount: 50000,
      customerId: null,
      voucher: {
        id: 'v1',
        number: 1,
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-1',
        createdAt: new Date('2026-01-10T10:00:00Z'),
        note: 'فروش به مشتری الف',
      },
    },
    {
      id: 'l2',
      account: FixedAccount.CUSTOMERS,
      amount: 150000,
      customerId: 'cust-1',
      voucher: {
        id: 'v1',
        number: 1,
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-1',
        createdAt: new Date('2026-01-10T10:00:00Z'),
        note: 'فروش به مشتری الف',
      },
    },
    {
      id: 'l3',
      account: FixedAccount.SALES,
      amount: -200000,
      customerId: null,
      voucher: {
        id: 'v1',
        number: 1,
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-1',
        createdAt: new Date('2026-01-10T10:00:00Z'),
        note: 'فروش به مشتری الف',
      },
    },

    // سند ۲: بهای تمام‌شده و خروج از انبار سند ۱ (تاریخ: 2026-01-10)
    // بدهکار: بهای تمام‌شده 120,000 | بستانکار: انبار 120,000
    {
      id: 'l4',
      account: FixedAccount.COGS,
      amount: 120000,
      customerId: null,
      voucher: {
        id: 'v2',
        number: 2,
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-1',
        createdAt: new Date('2026-01-10T10:05:00Z'),
        note: 'خروج انبار فاکتور ۱',
      },
    },
    {
      id: 'l5',
      account: FixedAccount.INVENTORY,
      amount: -120000,
      customerId: null,
      voucher: {
        id: 'v2',
        number: 2,
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-1',
        createdAt: new Date('2026-01-10T10:05:00Z'),
        note: 'خروج انبار فاکتور ۱',
      },
    },

    // سند ۳: دریافت وجه از مشتری به بانک (تاریخ: 2026-02-15)
    // بدهکار: بانک 100,000 | بستانکار: مشتری 100,000
    {
      id: 'l6',
      account: FixedAccount.BANK,
      amount: 100000,
      customerId: null,
      voucher: {
        id: 'v3',
        number: 3,
        sourceType: VoucherSourceType.RECEIPT,
        sourceId: 'rec-1',
        createdAt: new Date('2026-02-15T12:00:00Z'),
        note: 'تسویه بدهی مشتری الف',
      },
    },
    {
      id: 'l7',
      account: FixedAccount.CUSTOMERS,
      amount: -100000,
      customerId: 'cust-1',
      voucher: {
        id: 'v3',
        number: 3,
        sourceType: VoucherSourceType.RECEIPT,
        sourceId: 'rec-1',
        createdAt: new Date('2026-02-15T12:00:00Z'),
        note: 'تسویه بدهی مشتری الف',
      },
    },
  ];

  const mockCustomers = [
    {
      id: 'cust-1',
      firstName: 'علی',
      lastName: 'رضایی',
      phones: [{ phone: '09123456789' }],
    },
  ];

  const mockPrisma = {
    voucherLine: {
      findMany: jest.fn().mockImplementation((args?: any) => {
        if (!args || !args.where) return Promise.resolve(mockLines);
        // فیلتر زمانی
        let filtered = [...mockLines];
        if (args.where.account) {
          filtered = filtered.filter((l) => l.account === args.where.account);
        }
        if (args.where.customerId) {
          filtered = filtered.filter((l) => l.customerId === args.where.customerId);
        }
        if (args.where.voucher?.createdAt?.lt) {
          filtered = filtered.filter(
            (l) => l.voucher.createdAt < args.where.voucher.createdAt.lt,
          );
        }
        if (args.where.voucher?.createdAt?.gte) {
          filtered = filtered.filter(
            (l) => l.voucher.createdAt >= args.where.voucher.createdAt.gte,
          );
        }
        if (args.where.voucher?.createdAt?.lte) {
          filtered = filtered.filter(
            (l) => l.voucher.createdAt <= args.where.voucher.createdAt.lte,
          );
        }
        return Promise.resolve(filtered);
      }),
    },
    customer: {
      findMany: jest.fn().mockResolvedValue(mockCustomers),
    },
    purchaseInvoice: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrialBalanceService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<TrialBalanceService>(TrialBalanceService);
    jest.clearAllMocks();
  });

  it('should generate a balanced 4-column and 8-column trial balance', async () => {
    const tb = await service.getTrialBalance({
      includeZero: false,
      includeCustomerDetails: true,
    });

    expect(tb.isBalanced).toBe(true);
    // بدهکار کل باید دقیقاً برابر با بستانکار کل باشد
    expect(tb.totals.totalDebitTurn).toBe(tb.totals.totalCreditTurn);
    expect(tb.totals.totalClosingDebitBalance).toBe(
      tb.totals.totalClosingCreditBalance,
    );

    // بررسی مانده نهایی مشتری: بدهی اولیه 150،000 - دریافت 100،000 = 50،000 بدهکار
    const custMoein = tb.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS);
    expect(custMoein).toBeDefined();
    expect(custMoein?.debitTurn).toBe(150000);
    expect(custMoein?.creditTurn).toBe(100000);
    expect(custMoein?.debitBalance).toBe(50000);
    expect(custMoein?.creditBalance).toBe(0);

    // بررسی تفصیلی مشتری
    expect(tb.customerDetails).toBeDefined();
    expect(tb.customerDetails?.length).toBe(1);
    expect(tb.customerDetails?.[0].customerName).toBe('علی رضایی');
    expect(tb.customerDetails?.[0].closingDebitBalance).toBe(50000);

    // بررسی تجمیع در سطح کل و گروه
    const group1 = tb.groups.find((g) => g.code === '1'); // دارایی‌های جاری
    expect(group1).toBeDefined();
    expect(group1?.debitBalance).toBeGreaterThan(0);
  });

  it('should correctly segregate opening balance and period turns when date is filtered', async () => {
    // از تاریخ اول بهمن 2026 به بعد:
    // سند ۱ و ۲ در دی ماه (قبل از بهمن) جزو مانده ابتدای دوره هستند
    // سند ۳ در بهمن جزو گردش طی دوره است
    const tb = await service.getTrialBalance({
      from: '2026-02-01T00:00:00Z',
      to: '2026-02-28T23:59:59Z',
    });

    expect(tb.isBalanced).toBe(true);

    const custMoein = tb.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS);
    expect(custMoein).toBeDefined();
    // ابتدای دوره: ۱۵۰،۰۰۰ بدهکار
    expect(custMoein?.openingDebitBalance).toBe(150000);
    // طی دوره: ۱۰۰،۰۰۰ بستانکار
    expect(custMoein?.periodCredit).toBe(100000);
    // مانده نهایی: ۵۰،۰۰۰ بدهکار
    expect(custMoein?.closingDebitBalance).toBe(50000);
  });

  it('should generate accurate general ledger with chronological running balance', async () => {
    const gl = await service.getGeneralLedger(FixedAccount.CUSTOMERS, {});

    expect(gl.account).toBe(FixedAccount.CUSTOMERS);
    expect(gl.accountInfo.name).toBe('حساب مشتریان');
    expect(gl.entries.length).toBe(2);

    // ردیف اول: بدهکار ۱۵۰،۰۰۰، مانده ۱۵۰،۰۰۰
    expect(gl.entries[0].debit).toBe(150000);
    expect(gl.entries[0].credit).toBe(0);
    expect(gl.entries[0].runningBalance).toBe(150000);
    expect(gl.entries[0].counterparty?.name).toBe('علی رضایی');

    // ردیف دوم: بستانکار ۱۰۰،۰۰۰، مانده ۵۰،۰۰۰
    expect(gl.entries[1].debit).toBe(0);
    expect(gl.entries[1].credit).toBe(100000);
    expect(gl.entries[1].runningBalance).toBe(50000);

    // مانده نهایی
    expect(gl.closingBalance.amount).toBe(50000);
    expect(gl.closingBalance.debit).toBe(50000);
  });

  it('should return complete 3-level chart of accounts structure', () => {
    const coa = service.getChartOfAccounts();

    expect(coa.groups.length).toBeGreaterThan(0);
    // هر گروه باید حداقل یک کل داشته باشد
    for (const g of coa.groups) {
      expect(g.kols.length).toBeGreaterThan(0);
      for (const k of g.kols) {
        expect(k.moeins.length).toBeGreaterThan(0);
      }
    }
    // مپینگ باید شامل تمام حساب ثابت باشد
    expect(Object.keys(coa.mapping).sort()).toEqual(Object.values(FixedAccount).sort());
  });

  it('#61: فیلتر to به‌صورت تاریخ تنها (YYYY-MM-DD) اسناد همان روز را هم دربرمی‌گیرد', async () => {
    const tb = await service.getTrialBalance({
      from: '2026-02-15',
      to: '2026-02-15',
    });

    const custMoein = tb.moeins.find(
      (m) => m.fixedAccount === FixedAccount.CUSTOMERS,
    );
    expect(custMoein?.periodCredit).toBe(100000);

    const gl = await service.getGeneralLedger(FixedAccount.CUSTOMERS, {
      from: '2026-02-15',
      to: '2026-02-15',
    });
    expect(gl.entries).toHaveLength(1);
    expect(gl.entries[0].credit).toBe(100000);
  });

  it('01.01-F01: تراز ۸ ستونی با گردش بدهکار و بستانکار غیرصفر قبل از دوره، تساوی opening + period === cumulative را در تمام سطوح حفظ می‌کند', async () => {
    const tb = await service.getTrialBalance({
      from: '2026-03-01T00:00:00Z',
      to: '2026-03-31T23:59:59Z',
      includeCustomerDetails: true,
    });
    // قبل از 2026-03-01: مشتری 150,000 بدهکار و 100,000 بستانکار داشت (مانده خالص 50,000 بدهکار)
    // بیایید یک سند در دوره مارس هم اضافه کنیم:
    const marchLines = [
      ...mockLines,
      {
        id: 'l8',
        account: FixedAccount.CUSTOMERS,
        amount: 20000,
        customerId: 'cust-1',
        voucher: {
          id: 'v4',
          number: 4,
          sourceType: VoucherSourceType.SALE_INVOICE,
          sourceId: 'inv-2',
          createdAt: new Date('2026-03-10T10:00:00Z'),
          note: 'فروش جدید مارس',
        },
      },
      {
        id: 'l9',
        account: FixedAccount.SALES,
        amount: -20000,
        customerId: null,
        voucher: {
          id: 'v4',
          number: 4,
          sourceType: VoucherSourceType.SALE_INVOICE,
          sourceId: 'inv-2',
          createdAt: new Date('2026-03-10T10:00:00Z'),
          note: 'فروش جدید مارس',
        },
      },
    ];
    mockPrisma.voucherLine.findMany.mockResolvedValueOnce(marchLines);

    const report = await service.getTrialBalance({
      from: '2026-03-01T00:00:00Z',
      to: '2026-03-31T23:59:59Z',
      includeCustomerDetails: true,
    });

    expect(tb.isBalanced).toBe(true);
    expect(report.isBalanced).toBe(true);

    for (const list of [report.moeins, report.kols, report.groups]) {
      expect(list.length).toBeGreaterThan(0);
      for (const row of list) {
        expect(row.openingDebitBalance + row.periodDebit).toBe(row.cumulativeDebit);
        expect(row.openingCreditBalance + row.periodCredit).toBe(row.cumulativeCredit);
      }
    }

    const custMoein = report.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;
    expect(custMoein.openingDebitBalance).toBe(50000);
    expect(custMoein.openingCreditBalance).toBe(0);
    expect(custMoein.periodDebit).toBe(20000);
    expect(custMoein.cumulativeDebit).toBe(70000);
    expect(custMoein.cumulativeCredit).toBe(0);
    expect(custMoein.closingDebitBalance).toBe(70000);

    const custDetail = report.customerDetails!.find((c) => c.customerId === 'cust-1')!;
    expect(custDetail.openingDebitBalance).toBe(50000);
    expect(custDetail.openingCreditBalance).toBe(0);
    expect(custDetail.periodDebit).toBe(20000);
    expect(custDetail.openingDebitBalance + custDetail.periodDebit).toBe(custDetail.debitTurn);
    expect(custDetail.openingCreditBalance + custDetail.periodCredit).toBe(custDetail.creditTurn);
  });

  it('01.01-F04: فیلتر customerId در دفتر کل برای REFUND_PAYABLE هم اعمال می‌شود و برای حساب‌های غیرتفصیلی نادیده گرفته می‌شود', async () => {
    const refundLines = [
      {
        id: 'rp-1',
        account: FixedAccount.REFUND_PAYABLE,
        amount: -30000,
        customerId: 'cust-1',
        voucher: {
          id: 'vr-1',
          number: 10,
          sourceType: VoucherSourceType.SALE_CANCEL,
          sourceId: 'inv-c1',
          createdAt: new Date('2026-02-10T10:00:00Z'),
          note: 'بازپرداخت الف',
        },
      },
      {
        id: 'rp-2',
        account: FixedAccount.REFUND_PAYABLE,
        amount: -45000,
        customerId: 'cust-2',
        voucher: {
          id: 'vr-2',
          number: 11,
          sourceType: VoucherSourceType.SALE_CANCEL,
          sourceId: 'inv-c2',
          createdAt: new Date('2026-02-11T10:00:00Z'),
          note: 'بازپرداخت ب',
        },
      },
    ];
    mockPrisma.voucherLine.findMany.mockImplementationOnce(async (args: any) => {
      let filtered = [...refundLines];
      if (args.where.account) filtered = filtered.filter((l) => l.account === args.where.account);
      if (args.where.customerId) filtered = filtered.filter((l) => l.customerId === args.where.customerId);
      return filtered;
    });

    const gl = await service.getGeneralLedger(FixedAccount.REFUND_PAYABLE, {
      customerId: 'cust-1',
    });

    expect(gl.filter.customerId).toBe('cust-1');
    expect(gl.entries).toHaveLength(1);
    expect(gl.entries[0].counterparty?.id).toBe('cust-1');
    expect(gl.entries[0].credit).toBe(30000);
  });

  it('01.01-F07: ورودی‌های تاریخ نامعتبر و بازه وارونه با BadRequestException رد می‌شوند و مرز تهران اعمال می‌شود', async () => {
    await expect(
      service.getTrialBalance({ from: 'invalid-date' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getTrialBalance({ from: '2026-03-10', to: '2026-03-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getGeneralLedger(FixedAccount.CUSTOMERS, { to: '2025-02-29' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getGeneralLedger(FixedAccount.CUSTOMERS, {
        from: '2026-03-10',
        to: '2026-03-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('01.01-F11: مسیر تجمیع دیتابیسی ($queryRaw و aggregate و صفحه‌بندی) خروجی دقیق برمی‌گرداند', async () => {
    const dbAggPrisma = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([
          {
            account: FixedAccount.CUSTOMERS,
            openingDebit: 150_000,
            openingCredit: 100_000,
            periodDebit: 20_000,
            periodCredit: 0,
          },
          {
            account: FixedAccount.SALES,
            openingDebit: 0,
            openingCredit: 50_000,
            periodDebit: 0,
            periodCredit: 20_000,
          },
        ])
        .mockResolvedValueOnce([
          {
            customerId: 'cust-1',
            openingDebit: 150_000,
            openingCredit: 100_000,
            periodDebit: 20_000,
            periodCredit: 0,
          },
        ]),
      voucherLine: {
        aggregate: jest
          .fn()
          .mockResolvedValueOnce({ _sum: { amount: 50_000 } }) // opening
          .mockResolvedValueOnce({ _sum: { amount: 20_000 } }) // period debit
          .mockResolvedValueOnce({ _sum: { amount: 0 } }), // period credit
        count: jest.fn().mockResolvedValueOnce(1),
        findMany: jest.fn().mockResolvedValueOnce([
          {
            id: 'l-page-1',
            account: FixedAccount.CUSTOMERS,
            amount: 20_000,
            customerId: 'cust-1',
            note: null,
            voucher: {
              id: 'v4',
              number: 4,
              sourceType: VoucherSourceType.SALE_INVOICE,
              sourceId: 'inv-2',
              createdAt: new Date('2026-03-10T10:00:00Z'),
              note: 'فروش',
            },
          },
        ]),
      },
      customer: { findMany: jest.fn().mockResolvedValue(mockCustomers) },
      purchaseInvoice: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const mod = await Test.createTestingModule({
      providers: [
        TrialBalanceService,
        { provide: PrismaService, useValue: dbAggPrisma },
      ],
    }).compile();
    const aggService = mod.get(TrialBalanceService);

    const tb = await aggService.getTrialBalance({
      from: '2026-03-01',
      to: '2026-03-31',
      includeCustomerDetails: true,
    });
    expect(dbAggPrisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tb.isBalanced).toBe(true);
    const cust = tb.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;
    expect(cust.openingDebitBalance).toBe(50_000);
    expect(cust.periodDebit).toBe(20_000);
    expect(cust.cumulativeDebit).toBe(70_000);

    const gl = await aggService.getGeneralLedger(FixedAccount.CUSTOMERS, {
      from: '2026-03-01',
      to: '2026-03-31',
      page: 1,
      limit: 10,
    });
    expect(gl.openingBalance.amount).toBe(50_000);
    expect(gl.entries).toHaveLength(1);
    expect(gl.entries[0].runningBalance).toBe(70_000);
    expect(gl.entries[0].invoiceId).toBe('inv-2');
    expect(gl.meta).toEqual({ total: 1, page: 1, limit: 10, totalPages: 1 });
  });
});
