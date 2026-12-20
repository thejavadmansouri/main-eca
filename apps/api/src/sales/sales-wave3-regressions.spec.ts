import { Test, TestingModule } from '@nestjs/testing';
import {
  FixedAccount,
  InvoiceStatus,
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
import { SalesController } from './sales.controller';
import { ReceiptsService } from './receipts.service';

describe('Wave 3 Sales & Receipts Regressions', () => {
  it('cancelInvoice پس از مرجوعی اعتباری جزئی سند موازنه با بستانکار SALES_RETURN صادر می‌کند', async () => {
    const posting = {
      post: jest.fn(),
      latestPurchasePrices: jest.fn(async () => new Map([['p1', 6_000]])),
    };
    const ledger = { record: jest.fn(), balance: jest.fn() };
    const operation = { execute: jest.fn() };
    const events = { broadcast: jest.fn() };
    const returns = {};
    const systemLocations = {};

    const tx: any = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      saleInvoice: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        findUniqueOrThrow: jest.fn(async () => ({
          number: 501,
          customerId: 'c1',
          // فاکتور ۱۰۰٬۰۰۰ بود؛ ۳۰٬۰۰۰ مرجوعی اعتباری خورده → dueAmount = 70٬000
          dueAmount: 70_000,
          subtotal: 100_000,
          discount: 0,
          financeCharge: 0,
          paidAmount: 0,
        })),
        update: jest.fn(async () => ({})),
        findUnique: jest.fn(async () => ({
          id: 'inv-501',
          number: 501,
          status: InvoiceStatus.CANCELLED,
          subtotal: 100_000,
          discount: 0,
          customer: null,
          lines: [],
        })),
      },
      saleReturn: {
        aggregate: jest.fn(async () => ({ _sum: { refundAmount: 30_000 } })),
      },
      inventoryLog: {
        findMany: jest.fn(async () => [
          {
            id: 'log-1',
            productId: 'p1',
            locationId: 'loc-1',
            quantity: 10,
            lineDiscount: 0,
          },
        ]),
      },
      saleReturnLine: {
        groupBy: jest.fn(async () => [
          { saleLogId: 'log-1', _sum: { quantity: 3 } },
        ]),
      },
      voucher: {
        findFirst: jest.fn(async () => ({ id: 'v-orig' })),
      },
      saleCorrectionLine: {
        findMany: jest.fn(async () => []),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesService,
        { provide: PrismaService, useValue: tx },
        { provide: InventoryOperationService, useValue: operation },
        { provide: LedgerService, useValue: ledger },
        { provide: SystemLocationsService, useValue: systemLocations },
        { provide: EventsGateway, useValue: events },
        { provide: PostingService, useValue: posting },
        { provide: ReturnsService, useValue: returns },
      ],
    }).compile();

    const sales = module.get(SalesService);
    await sales.cancelInvoice('inv-501', 'انصراف مشتری', 'u1');

    expect(posting.post).toHaveBeenCalledTimes(1);
    const call = posting.post.mock.calls[0][1];
    expect(call.sourceType).toBe(VoucherSourceType.SALE_CANCEL);
    // جمع ردیف‌های سند باید دقیقاً صفر باشد (بدون VOUCHER_UNBALANCED)
    const voucherSum = call.lines.reduce(
      (s: number, l: { amount: number }) => s + l.amount,
      0,
    );
    expect(voucherSum).toBe(0);
    expect(call.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          account: FixedAccount.SALES_RETURN,
          amount: -30_000,
        }),
        expect.objectContaining({
          account: FixedAccount.CUSTOMERS,
          amount: -70_000,
        }),
        expect.objectContaining({
          account: FixedAccount.SALES,
          amount: 100_000,
        }),
      ]),
    );
  });

  it('ReceiptsService در تخصیص FIFO سود مدت‌دار چک (financeCharge) را از مبلغ تخصیص‌یافته به فاکتورها کسر می‌کند', async () => {
    const posting = { post: jest.fn() };
    const ledger = {
      record: jest.fn(),
      balance: jest.fn(async () => 10_000_000),
    };
    const events = { broadcast: jest.fn() };

    const invoiceUpdates: any[] = [];
    const tx: any = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      $queryRaw: jest.fn(async () => [{ id: 'c1' }]),
      receipt: {
        findUnique: jest.fn(async () => null),
        create: jest.fn(async () => ({ id: 'rec-fifo', number: 12 })),
      },
      receiptPayment: {
        create: jest.fn(async () => ({ id: 'rp-1' })),
      },
      cheque: {
        create: jest.fn(async () => ({ id: 'ch-1' })),
      },
      shopSettings: {
        findFirst: jest.fn(async () => null),
      },
      saleInvoice: {
        findMany: jest.fn(async () => [
          {
            id: 'inv-open-1',
            dueAmount: 10_000_000,
          },
        ]),
        updateMany: jest.fn(async (args: any) => {
          invoiceUpdates.push(args);
          return { count: 1 };
        }),
        findUniqueOrThrow: jest.fn(async () => ({
          dueAmount: 0,
        })),
      },
      receiptAllocation: {
        create: jest.fn(async () => ({})),
      },
      treasuryAccount: {
        findFirst: jest.fn(async () => null),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReceiptsService,
        { provide: PrismaService, useValue: tx },
        { provide: LedgerService, useValue: ledger },
        { provide: EventsGateway, useValue: events },
        { provide: PostingService, useValue: posting },
      ],
    }).compile();

    const receipts = module.get(ReceiptsService);
    await receipts.createReceiptInTx(
      tx,
      {
        customerId: 'c1',
        allowOverpayment: true,
        // بدون targetInvoiceId → تخصیص FIFO
        payments: [
          {
            method: PaymentMethod.CHEQUE,
            amount: 10_800_000,
            cheque: {
              number: 'CH-FIFO-1',
              dueDate: new Date('2026-12-30').toISOString(),
              charge: 800_000,
            } as any,
          },
        ],
      } as any,
      'u1',
    );

    // فقط اصل بدهی (۱۰٬۰۰۰٬۰۰۰ = ۱۰٬۸۰۰٬۰۰۰ − ۸۰۰٬۰۰۰) باید از dueAmount کم شود، نه ۱۰٬۸۰۰٬۰۰۰!
    expect(invoiceUpdates).toEqual([
      expect.objectContaining({
        where: expect.objectContaining({ id: 'inv-open-1' }),
        data: {
          dueAmount: { decrement: 10_000_000 },
          paidAmount: { increment: 10_000_000 },
        },
      }),
    ]);
  });

  describe('02.05-F05: جلوگیری از بازنویسی بی‌مجوز قیمت رسمی کاتالوگ توسط نقش SALES', () => {
    function buildCreateInvoiceHarness(existingSalePrice: number | null) {
      const createMany = jest.fn(async () => ({ count: 1 }));
      const posting = {
        post: jest.fn(),
        latestPurchasePrices: jest.fn(async () => new Map([['p1', 300_000]])),
      };
      const ledger = { record: jest.fn(), balance: jest.fn(async () => 0) };
      const operation = { execute: jest.fn(async () => ({})) };
      const events = { broadcast: jest.fn() };
      const returns = {};
      const systemLocations = {
        unregisteredStock: jest.fn(async () => 'loc-unreg'),
      };

      const tx: any = {
        $transaction: jest.fn(async (cb: any) => cb(tx)),
        saleInvoice: {
          findUnique: jest.fn(async (args: any) => {
            if (args?.where?.id === 'inv-1') {
              return {
                id: 'inv-1',
                number: 1001,
                status: InvoiceStatus.CONFIRMED,
                subtotal: 420_000,
                discount: 0,
                financeCharge: 0,
                total: 420_000,
                paidAmount: 420_000,
                dueAmount: 0,
                customer: null,
                lines: [],
                payments: [],
              };
            }
            return null;
          }),
          create: jest.fn(async () => ({ id: 'inv-1', number: 1001 })),
        },
        warehouse: {
          findUnique: jest.fn(async () => ({ id: 'wh-1', name: 'اصلی' })),
        },
        location: {
          findMany: jest.fn(async () => [{ id: 'loc-1' }]),
        },
        productPrice: {
          findMany: jest.fn(async () =>
            existingSalePrice !== null
              ? [
                  {
                    productId: 'p1',
                    salePrice: existingSalePrice,
                    purchasePrice: 300_000,
                    wholesalePrice: null,
                  },
                ]
              : [],
          ),
          createMany,
        },
        treasuryAccount: {
          findFirst: jest.fn(async () => null),
        },
        payment: {
          create: jest.fn(async () => ({ id: 'pay-1' })),
        },
        saleCorrectionLine: {
          findMany: jest.fn(async () => []),
        },
        saleReturn: {
          aggregate: jest.fn(async () => ({ _sum: { refundAmount: 0 } })),
        },
      };

      return { tx, createMany, posting, ledger, operation, events, returns, systemLocations };
    }

    async function makeService(h: ReturnType<typeof buildCreateInvoiceHarness>) {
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

    const baseDto = (unitPrice: number, lineDiscount = 0) => ({
      idempotencyKey: `idem-${unitPrice}-${lineDiscount}`,
      warehouseId: 'wh-1',
      lines: [
        {
          productId: 'p1',
          locationId: 'loc-1',
          quantity: 1,
          unitPrice,
          ...(lineDiscount ? { discount: lineDiscount } : {}),
        },
      ],
    });

    it('فروشنده (SALES) با وجود قیمت مصوب ۵۰۰٬۰۰۰ و ثبت فاکتور با ۴۲۰٬۰۰۰ نباید ProductPrice کاتالوگ را بازنویسی کند', async () => {
      const h = buildCreateInvoiceHarness(500_000);
      const sales = await makeService(h);

      await (sales.createInvoice as any)(baseDto(420_000), 'u-sales', undefined, Role.SALES);

      // فاکتور خودش با قیمت توافقی ۴۲۰٬۰۰۰ ثبت شده است
      expect(h.operation.execute).toHaveBeenCalledWith(
        expect.objectContaining({ unitPrice: 420_000 }),
        h.tx,
      );
      // اما قیمت مصوب کاتالوگ دست‌نخورده می‌ماند
      expect(h.createMany).not.toHaveBeenCalled();
    });

    it('فروشنده (SALES) فقط برای کالای فاقد قیمت مصوب می‌تواند قیمت اولیه را ثبت کند', async () => {
      const h = buildCreateInvoiceHarness(null);
      const sales = await makeService(h);

      await (sales.createInvoice as any)(baseDto(350_000), 'u-sales', undefined, Role.SALES);

      expect(h.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            productId: 'p1',
            salePrice: 350_000,
          }),
        ],
      });
    });

    it('مدیر (MANAGER/ADMIN) می‌تواند قیمت رسمی کاتالوگ را هنگام فروش به‌روزرسانی کند', async () => {
      const h = buildCreateInvoiceHarness(500_000);
      const sales = await makeService(h);

      await (sales.createInvoice as any)(baseDto(420_000), 'u-mgr', undefined, Role.MANAGER);

      expect(h.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            productId: 'p1',
            salePrice: 420_000,
          }),
        ],
      });
    });

    it('تخفیف ردیف توسط SALES روی کالای دارای قیمت مصوب نیز قیمت کاتالوگ را تغییر نمی‌دهد', async () => {
      const h = buildCreateInvoiceHarness(500_000);
      const sales = await makeService(h);

      await (sales.createInvoice as any)(baseDto(420_000, 20_000), 'u-sales', undefined, Role.SALES);

      expect(h.createMany).not.toHaveBeenCalled();
    });

    it('SalesController.createInvoice نقش کاربر را به SalesService.createInvoice منتقل می‌کند', async () => {
      const salesMock = { createInvoice: jest.fn(async () => ({ id: 'inv-1' })) };
      const controller = new SalesController(
        salesMock as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
      );

      await controller.createInvoice(baseDto(420_000) as any, {
        user: { userId: 'u-sales', role: Role.SALES },
      });

      expect(salesMock.createInvoice).toHaveBeenCalledWith(
        expect.anything(),
        'u-sales',
        undefined,
        Role.SALES,
      );
    });
  });
});
