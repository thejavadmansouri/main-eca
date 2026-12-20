import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  FixedAccount,
  InvoiceStatus,
  LedgerEntryType,
  PaymentMethod,
  Role,
  VoucherSourceType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PostingService } from '../vouchers/posting.service';
import { LedgerService } from './ledger.service';
import { ReturnsService } from './returns.service';
import { SalesService } from './sales.service';

describe('SalesService — 02.05-F03, 02.05-F04, 02.05-F08, 02.05-F09', () => {
  function buildHarness(opts?: {
    creditLimit?: number;
    balance?: number;
    existingOpenAccount?: { id: string } | null;
    existingSalePrice?: number | null;
  }) {
    const creditLimit = opts?.creditLimit ?? 0;
    const balance = opts?.balance ?? 0;

    const posting = {
      post: jest.fn<
        Promise<{ id: string }>,
        [
          unknown,
          {
            sourceType: VoucherSourceType;
            lines: Array<{ account: FixedAccount; amount: number }>;
          },
        ]
      >(async () => ({ id: 'v-1' })),
      latestPurchasePrices: jest.fn(async () => new Map([['p1', 60_000]])),
    };
    const ledger = {
      record: jest.fn(async () => ({ id: 'led-1' })),
      balance: jest.fn(async () => balance),
    };
    const operation = {
      execute: jest.fn(async () => ({ id: 'log-1' })),
    };
    const events = { broadcast: jest.fn() };
    const returns = {};
    const systemLocations = {
      unregisteredStock: jest.fn(async () => 'loc-unreg'),
    };

    const createdPayments: any[] = [];
    const createdCheques: any[] = [];
    const createdOpenAccounts: any[] = [];

    const tx: any = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      saleInvoice: {
        findUnique: jest.fn(async (args: any) => {
          if (args?.where?.id === 'inv-1') {
            return {
              id: 'inv-1',
              number: 1001,
              status: InvoiceStatus.CONFIRMED,
              subtotal: 100_000,
              discount: 0,
              financeCharge: 0,
              total: 100_000,
              paidAmount: 100_000,
              dueAmount: 0,
              customer: null,
              lines: [],
              payments: createdPayments,
            };
          }
          return null;
        }),
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
        create: jest.fn(async (args: any) => ({
          id: 'inv-1',
          number: 1001,
          ...args.data,
        })),
      },
      warehouse: {
        findUnique: jest.fn(async () => ({ id: 'wh-1', name: 'اصلی' })),
      },
      location: {
        findMany: jest.fn(async () => [{ id: 'loc-1' }]),
      },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          creditLimit,
          creditDays: 15,
        })),
      },
      openAccount: {
        findFirst: jest.fn(async () => opts?.existingOpenAccount ?? null),
        findUnique: jest.fn(async () => null),
        create: jest.fn(async (args: any) => {
          const row = { id: 'oa-new-1', ...args.data };
          createdOpenAccounts.push(row);
          return row;
        }),
      },
      productPrice: {
        findMany: jest.fn(async () =>
          opts?.existingSalePrice !== undefined && opts.existingSalePrice !== null
            ? [
                {
                  productId: 'p1',
                  salePrice: opts.existingSalePrice,
                  purchasePrice: 60_000,
                  wholesalePrice: null,
                },
              ]
            : [],
        ),
        createMany: jest.fn(async () => ({ count: 1 })),
      },
      treasuryAccount: {
        findFirst: jest.fn(async () => null),
      },
      payment: {
        create: jest.fn(async (args: any) => {
          const row = { id: `pay-${createdPayments.length + 1}`, ...args.data };
          createdPayments.push(row);
          return row;
        }),
      },
      cheque: {
        create: jest.fn(async (args: any) => {
          const row = { id: `ch-${createdCheques.length + 1}`, ...args.data };
          createdCheques.push(row);
          return row;
        }),
      },
      saleCorrectionLine: {
        findMany: jest.fn(async () => []),
      },
      saleReturn: {
        aggregate: jest.fn(async () => ({ _sum: { refundAmount: 0 } })),
      },
    };

    return {
      tx,
      posting,
      ledger,
      operation,
      events,
      returns,
      systemLocations,
      createdPayments,
      createdCheques,
      createdOpenAccounts,
    };
  }

  async function makeService(h: ReturnType<typeof buildHarness>) {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesService,
        { provide: PrismaService, useValue: h.tx },
        { provide: InventoryOperationService, useValue: h.operation },
        { provide: LedgerService, useValue: h.ledger },
        { provide: SystemLocationsService, useValue: h.systemLocations },
        { provide: EventsGateway, useValue: h.events },
        { provide: PostingService, useValue: h.posting },
        { provide: ReturnsService, useValue: h.returns },
      ],
    }).compile();
    return module.get(SalesService);
  }

  it('02.05-F09: فروش نقدی پیش‌فرض بدون ارسال payments سطر CASH می‌سازد، موجودی کم می‌کند و سند متوازن ثبت می‌کند', async () => {
    const h = buildHarness({ existingSalePrice: 100_000 });
    const sales = await makeService(h);

    await sales.createInvoice(
      {
        idempotencyKey: 'k-cash-1',
        warehouseId: 'wh-1',
        lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 2, unitPrice: 100_000 }],
      },
      'u-1',
      undefined,
      Role.SALES,
    );

    expect(h.operation.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'SALE',
        productId: 'p1',
        locationId: 'loc-1',
        quantity: 2,
        unitPrice: 100_000,
      }),
      h.tx,
    );
    expect(h.createdPayments).toEqual([
      expect.objectContaining({ method: PaymentMethod.CASH, amount: 200_000 }),
    ]);
    const voucherCall = h.posting.post.mock.calls[0][1];
    expect(voucherCall.sourceType).toBe(VoucherSourceType.SALE_INVOICE);
    expect(voucherCall.lines.reduce((s: number, l: any) => s + l.amount, 0)).toBe(0);
  });

  it('02.05-F09: فروش ترکیبی CASH + CARD + CREDIT جمع‌ها، دفتر مشتری و سند را دقیق می‌سازد', async () => {
    const h = buildHarness({ creditLimit: 500_000, balance: 100_000 });
    const sales = await makeService(h);

    await sales.createInvoice(
      {
        idempotencyKey: 'k-mix-1',
        warehouseId: 'wh-1',
        customerId: 'cust-1',
        lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 5, unitPrice: 100_000 }],
        payments: [
          { method: PaymentMethod.CASH, amount: 150_000 },
          { method: PaymentMethod.CARD, amount: 100_000 },
          { method: PaymentMethod.CREDIT, amount: 250_000 },
        ],
      },
      'u-1',
      undefined,
      Role.SALES,
    );

    expect(h.tx.saleInvoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotal: 500_000,
          total: 500_000,
          paidAmount: 250_000,
          dueAmount: 250_000,
        }),
      }),
    );
    expect(h.ledger.record).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        customerId: 'cust-1',
        type: LedgerEntryType.INVOICE,
        amount: 250_000,
      }),
    );
    const voucherCall = h.posting.post.mock.calls[0][1];
    expect(voucherCall.lines.reduce((s: number, l: any) => s + l.amount, 0)).toBe(0);
  });

  it('02.05-F09: چک مدت‌دار سود (financeCharge) را به total اضافه می‌کند و در Cheque و سند FINANCE_CHARGE ثبت می‌شود', async () => {
    const h = buildHarness();
    const sales = await makeService(h);

    await sales.createInvoice(
      {
        idempotencyKey: 'k-chq-1',
        warehouseId: 'wh-1',
        customerId: 'cust-1',
        lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 1, unitPrice: 1_000_000 }],
        payments: [
          {
            method: PaymentMethod.CHEQUE,
            amount: 1_000_000,
            cheque: {
              number: 'CH-100',
              dueDate: '2027-01-15T00:00:00.000Z',
              rateBp: 300, // 3% ماهانه × 2 ماه = 60,000
              months: 2,
              rateMode: 'MONTHLY',
            },
          },
        ],
      },
      'u-1',
      undefined,
      Role.MANAGER,
    );

    expect(h.tx.saleInvoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotal: 1_000_000,
          financeCharge: 60_000,
          total: 1_060_000,
          paidAmount: 1_060_000,
          dueAmount: 0,
        }),
      }),
    );
    expect(h.createdCheques).toEqual([
      expect.objectContaining({ number: 'CH-100', charge: 60_000, rateBp: 300, months: 2 }),
    ]);
    const voucherCall = h.posting.post.mock.calls[0][1];
    expect(voucherCall.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ account: FixedAccount.FINANCE_CHARGE, amount: -60_000 }),
        expect.objectContaining({ account: FixedAccount.CHEQUES, amount: 1_060_000 }),
      ]),
    );
    expect(voucherCall.lines.reduce((s: number, l: any) => s + l.amount, 0)).toBe(0);
  });

  it('02.05-F04: عدم توازن sum(CREDIT) با dueAmount (±1 و کسری ترکیبی) با 400 رد می‌شود و هیچ تراکنشی باز نمی‌شود', async () => {
    const h = buildHarness();
    const sales = await makeService(h);

    for (const badCredit of [50_000, 69_999, 70_001]) {
      await expect(
        sales.createInvoice(
          {
            idempotencyKey: `k-bad-credit-${badCredit}`,
            warehouseId: 'wh-1',
            customerId: 'cust-1',
            lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 1, unitPrice: 100_000 }],
            payments: [
              { method: PaymentMethod.CASH, amount: 30_000 },
              { method: PaymentMethod.CREDIT, amount: badCredit },
            ],
          },
          'u-1',
          undefined,
          Role.SALES,
        ),
      ).rejects.toThrow(BadRequestException);
    }

    expect(h.tx.$transaction).not.toHaveBeenCalled();
    expect(h.operation.execute).not.toHaveBeenCalled();
    expect(h.posting.post).not.toHaveBeenCalled();
  });

  it('02.05-F03: در openOnAccount وقتی سقف اعتبار رد می‌شود، OpenAccount جدید ساخته نمی‌شود', async () => {
    const h = buildHarness({ creditLimit: 1_000_000, balance: 800_000 });
    const sales = await makeService(h);

    await expect(
      (sales.createInvoice as any)(
        {
          idempotencyKey: 'k-oa-over',
          warehouseId: 'wh-1',
          customerId: 'cust-1',
          openOnAccount: true,
          lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 1, unitPrice: 300_000 }],
        },
        'u-1',
        undefined,
        Role.SALES,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(h.createdOpenAccounts).toHaveLength(0);
    expect(h.tx.openAccount.create).not.toHaveBeenCalled();
    expect(h.tx.saleInvoice.create).not.toHaveBeenCalled();
  });

  it('02.05-F03: در openOnAccount معتبر، OpenAccount داخل تراکنش ایجاد و فاکتور OPEN می‌شود', async () => {
    const h = buildHarness({ creditLimit: 1_000_000, balance: 700_000 });
    const sales = await makeService(h);

    await (sales.createInvoice as any)(
      {
        idempotencyKey: 'k-oa-exact',
        warehouseId: 'wh-1',
        customerId: 'cust-1',
        openOnAccount: true,
        lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 1, unitPrice: 300_000 }],
      },
      'u-1',
      undefined,
      Role.SALES,
    );

    expect(h.tx.openAccount.create).toHaveBeenCalledTimes(1);
    expect(h.tx.saleInvoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: InvoiceStatus.OPEN,
          accountId: 'oa-new-1',
          dueAmount: 300_000,
          paidAmount: 0,
        }),
      }),
    );
    expect(h.events.broadcast).toHaveBeenCalledWith({
      type: 'open-account.created',
      customerId: 'cust-1',
    });
  });

  it('02.05-F09: ردیف تکراری با DUPLICATE_LINE رد می‌شود و replay کلید یکتا فاکتور قبلی را برمی‌گرداند', async () => {
    const h = buildHarness();
    const sales = await makeService(h);

    await expect(
      sales.createInvoice(
        {
          idempotencyKey: 'k-dup-line',
          warehouseId: 'wh-1',
          lines: [
            { productId: 'p1', locationId: 'loc-1', quantity: 1, unitPrice: 10_000 },
            { productId: 'p1', locationId: 'loc-1', quantity: 2, unitPrice: 10_000 },
          ],
        },
        'u-1',
      ),
    ).rejects.toMatchObject({ response: { error: 'DUPLICATE_LINE' } });

    h.tx.saleInvoice.findUnique.mockResolvedValueOnce({ id: 'inv-1', number: 1001 });
    const replayed = await sales.createInvoice(
      {
        idempotencyKey: 'k-existing',
        warehouseId: 'wh-1',
        lines: [{ productId: 'p1', locationId: 'loc-1', quantity: 1, unitPrice: 10_000 }],
      },
      'u-1',
    );
    expect(replayed.id).toBe('inv-1');
    expect(h.tx.$transaction).not.toHaveBeenCalled();
  });

  it('02.05-F08: findAll ارقام فارسی و عربی را پیش از Number() نرمال می‌کند و ورودی فاصله‌دار را number=0 نمی‌سازد', async () => {
    const h = buildHarness();
    h.tx.$transaction.mockImplementation(async (ops: any) =>
      Array.isArray(ops) ? Promise.all(ops) : ops(h.tx),
    );
    const sales = await makeService(h);

    await sales.findAll({ q: '۱۲۳۴' });
    const callFa = h.tx.saleInvoice.findMany.mock.calls[0][0];
    expect(callFa.where.OR).toEqual(
      expect.arrayContaining([{ number: 1234 }]),
    );

    await sales.findAll({ q: '١٠٠١' });
    const callAr = h.tx.saleInvoice.findMany.mock.calls[1][0];
    expect(callAr.where.OR).toEqual(
      expect.arrayContaining([{ number: 1001 }]),
    );

    await sales.findAll({ q: '   ' });
    const callSpaces = h.tx.saleInvoice.findMany.mock.calls[2][0];
    expect(callSpaces.where.OR).toBeUndefined();
  });
});
