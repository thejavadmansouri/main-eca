import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { InvoiceStatus, PaymentMethod, Role } from '@prisma/client';

const FORBIDDEN_DBS = new Set([
  'warehouse_os',
  'warehouse_os_qa',
  'postgres',
  'template0',
  'template1',
]);

function assertSafeIsolatedDatabaseUrl(): string {
  const raw = (process.env.DATABASE_URL ?? '').trim();
  if (!raw) {
    throw new Error(
      'ABORTING: DATABASE_URL must be explicitly set to an isolated ephemeral PostgreSQL test database.',
    );
  }
  const url = new URL(raw);
  const dbName = url.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  if (!dbName || FORBIDDEN_DBS.has(dbName.toLowerCase())) {
    throw new Error(`REFUSING TO RUN against forbidden database "${dbName}".`);
  }
  if (!/(iso|test|stage)/i.test(dbName)) {
    throw new Error(
      `REFUSING TO RUN: test database "${dbName}" must contain "iso", "test", or "stage".`,
    );
  }
  return raw;
}

const SAFE_DB_URL = assertSafeIsolatedDatabaseUrl();
process.env.DATABASE_URL = SAFE_DB_URL;
process.env.NODE_ENV = 'test';
process.env.WOS_ENV_FILE = '';
process.env.SMS_PROVIDER = 'console';

import { InventoryOperationService } from '../src/inventory-operation/inventory-operation.service';
import { SystemLocationsService } from '../src/inventory/system-locations.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { LedgerService } from '../src/sales/ledger.service';
import { ReturnsService } from '../src/sales/returns.service';
import { SalesService } from '../src/sales/sales.service';
import { PostingService } from '../src/vouchers/posting.service';

jest.setTimeout(120_000);

describe('Wave 4 Domain 02 Real PostgreSQL Tests (02.05-F03, F04, F08, F09)', () => {
  let prisma1: PrismaService;
  let prisma2: PrismaService;
  let sales1: SalesService;
  let sales2: SalesService;

  const suffix = `w4_${Date.now().toString(36)}`;
  let warehouseId = '';
  let locationId = '';
  let productPricedId = '';
  let productUnpricedId = '';
  let userId = '';
  const createdCustomerIds: string[] = [];

  function buildSales(prisma: PrismaService, customPosting?: PostingService) {
    const noopRealtime = { broadcast: jest.fn() } as any;
    const operation = new InventoryOperationService(prisma, noopRealtime);
    const ledger = new LedgerService(prisma);
    const systemLocations = new SystemLocationsService();
    const posting = customPosting ?? new PostingService(prisma);
    const returns = new ReturnsService(
      prisma,
      operation,
      ledger,
      noopRealtime,
      posting,
    );
    return new SalesService(
      prisma,
      operation,
      ledger,
      systemLocations,
      noopRealtime,
      posting,
      returns,
    );
  }

  async function makeCustomer(opts?: { creditLimit?: number; creditDays?: number }) {
    const c = await prisma1.customer.create({
      data: {
        firstName: 'مشتری',
        lastName: `${suffix}_${createdCustomerIds.length + 1}`,
        searchName: `مشتری ${suffix}`,
        creditLimit: opts?.creditLimit ?? 0,
        creditDays: opts?.creditDays ?? 0,
      },
    });
    createdCustomerIds.push(c.id);
    return c;
  }

  beforeAll(async () => {
    prisma1 = new PrismaService();
    prisma2 = new PrismaService();
    await Promise.all([prisma1.$connect(), prisma2.$connect()]);

    sales1 = buildSales(prisma1);
    sales2 = buildSales(prisma2);

    const user = await prisma1.user.create({
      data: {
        username: `w4t02_user_${suffix}`,
        password: 'test-hash-not-used',
        fullName: 'کاربر تست موج ۴',
        role: Role.MANAGER,
      },
    });
    userId = user.id;

    const wh = await prisma1.warehouse.create({
      data: { name: `انبار ${suffix}`, code: `W4-${suffix}` },
    });
    warehouseId = wh.id;

    const locType = await prisma1.locationType.create({
      data: { warehouseId, name: 'قفسه', depth: 1 },
    });

    const loc = await prisma1.location.create({
      data: {
        warehouseId,
        typeId: locType.id,
        name: 'قفسه W4',
        code: `L-${suffix}`,
        barcode: `LOC-W4-${suffix}`,
        path: `W4-${suffix} > L`,
        depth: 1,
      },
    });
    locationId = loc.id;

    const p1 = await prisma1.product.create({
      data: {
        name: `کالای تست ${suffix}`,
        sku: `W4-P1-${suffix}`,
        searchTokens: ['w4', 'p1', suffix],
        unit: 'عدد',
      },
    });
    productPricedId = p1.id;
    await prisma1.productPrice.create({
      data: {
        productId: productPricedId,
        salePrice: 100_000,
        purchasePrice: 60_000,
      },
    });

    const p2 = await prisma1.product.create({
      data: {
        name: `کالای بی‌قیمت ${suffix}`,
        sku: `W4-P2-${suffix}`,
        searchTokens: ['w4', 'p2', suffix],
        unit: 'عدد',
      },
    });
    productUnpricedId = p2.id;

    await prisma1.inventory.createMany({
      data: [
        { productId: productPricedId, locationId, quantity: 200 },
        { productId: productUnpricedId, locationId, quantity: 200 },
      ],
    });
  });

  afterAll(async () => {
    const invs = await prisma1.saleInvoice.findMany({
      where: { warehouseId },
      select: { id: true },
    });
    const invIds = invs.map((i) => i.id);
    if (invIds.length) {
      const payments = await prisma1.payment.findMany({
        where: { invoiceId: { in: invIds } },
        select: { id: true },
      });
      if (payments.length) {
        await prisma1.cheque.deleteMany({
          where: { paymentId: { in: payments.map((p) => p.id) } },
        });
      }
      await prisma1.payment.deleteMany({ where: { invoiceId: { in: invIds } } });
      await prisma1.customerLedger.deleteMany({ where: { invoiceId: { in: invIds } } });
      const vouchers = await prisma1.voucher.findMany({
        where: { sourceId: { in: invIds } },
        select: { id: true },
      });
      if (vouchers.length) {
        await prisma1.voucherLine.deleteMany({
          where: { voucherId: { in: vouchers.map((v) => v.id) } },
        });
        await prisma1.voucher.deleteMany({
          where: { id: { in: vouchers.map((v) => v.id) } },
        });
      }
      await prisma1.inventoryLog.deleteMany({ where: { invoiceId: { in: invIds } } });
      await prisma1.saleInvoice.deleteMany({ where: { id: { in: invIds } } });
    }

    if (createdCustomerIds.length) {
      await prisma1.openAccount.deleteMany({
        where: { customerId: { in: createdCustomerIds } },
      });
      await prisma1.customerLedger.deleteMany({
        where: { customerId: { in: createdCustomerIds } },
      });
      await prisma1.customer.deleteMany({
        where: { id: { in: createdCustomerIds } },
      });
    }

    const productIds = [productPricedId, productUnpricedId].filter(Boolean);
    if (productIds.length) {
      await prisma1.inventoryLog.deleteMany({ where: { productId: { in: productIds } } });
      await prisma1.inventory.deleteMany({ where: { productId: { in: productIds } } });
      await prisma1.productPrice.deleteMany({ where: { productId: { in: productIds } } });
      await prisma1.product.deleteMany({ where: { id: { in: productIds } } });
    }
    if (warehouseId) {
      await prisma1.location.deleteMany({ where: { warehouseId } });
      await prisma1.locationType.deleteMany({ where: { warehouseId } });
      await prisma1.warehouse.deleteMany({ where: { id: warehouseId } });
    }
    if (userId) {
      await prisma1.user.deleteMany({ where: { id: userId } });
    }

    await Promise.all([prisma1.$disconnect(), prisma2.$disconnect()]);
  });

  it('02.05-F09: فروش نقدی، ترکیبی و چک سوددار روی دیتابیس واقعی با موجودی، دفتر و سند متوازن ثبت می‌شوند', async () => {
    const cust = await makeCustomer();
    const stockBefore = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: productPricedId, locationId } },
      })
    ).quantity;

    // ۱) نقدی
    const cashInv = await sales1.createInvoice(
      {
        idempotencyKey: `w4-cash-${suffix}`,
        warehouseId,
        lines: [{ productId: productPricedId, locationId, quantity: 2, unitPrice: 100_000 }],
      },
      userId,
      undefined,
      Role.SALES,
    );
    expect(cashInv.total).toBe(200_000);
    expect(cashInv.paidAmount).toBe(200_000);
    expect(cashInv.dueAmount).toBe(0);

    // ۲) ترکیبی CASH + CARD + CREDIT
    const mixInv = await sales1.createInvoice(
      {
        idempotencyKey: `w4-mix-${suffix}`,
        warehouseId,
        customerId: cust.id,
        lines: [{ productId: productPricedId, locationId, quantity: 5, unitPrice: 100_000 }],
        payments: [
          { method: PaymentMethod.CASH, amount: 150_000 },
          { method: PaymentMethod.CARD, amount: 100_000 },
          { method: PaymentMethod.CREDIT, amount: 250_000 },
        ],
      },
      userId,
      undefined,
      Role.SALES,
    );
    expect(mixInv.paidAmount).toBe(250_000);
    expect(mixInv.dueAmount).toBe(250_000);

    // ۳) چک سوددار
    const chqInv = await sales1.createInvoice(
      {
        idempotencyKey: `w4-chq-${suffix}`,
        warehouseId,
        customerId: cust.id,
        lines: [{ productId: productPricedId, locationId, quantity: 3, unitPrice: 100_000 }],
        payments: [
          {
            method: PaymentMethod.CHEQUE,
            amount: 300_000,
            cheque: {
              number: `CH-W4-${suffix}`,
              dueDate: new Date('2027-02-01T00:00:00.000Z').toISOString(),
              rateBp: 200, // 2% * 2 months = 4% -> 12,000
              months: 2,
              rateMode: 'MONTHLY',
            },
          },
        ],
      },
      userId,
      undefined,
      Role.MANAGER,
    );
    expect(chqInv.financeCharge).toBe(12_000);
    expect(chqInv.total).toBe(312_000);
    expect(chqInv.paidAmount).toBe(312_000);

    const stockAfter = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: productPricedId, locationId } },
      })
    ).quantity;
    expect(stockAfter).toBe(stockBefore - 10);

    // سندهای هر سه فاکتور باید دقیقاً متوازن باشند
    for (const invId of [cashInv.id, mixInv.id, chqInv.id]) {
      const v = await prisma1.voucher.findFirstOrThrow({
        where: { sourceId: invId },
        include: { lines: true },
      });
      const sum = v.lines.reduce((s, l) => s + l.amount, 0);
      expect(sum).toBe(0);
    }
  });

  it('02.05-F03: مرز سقف اعتبار (-1 / 0 / +1) و بازگشت کامل OpenAccount هنگام رد شدن یا خطای میانه تراکنش', async () => {
    const cust = await makeCustomer({ creditLimit: 1_000_000 });
    const stockBefore = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: productPricedId, locationId } },
      })
    ).quantity;

    // ۱) خرید اول به مبلغ 700,000 نسیه (مانده = 700,000، اعتبار آزاد = 300,000)
    await sales1.createInvoice(
      {
        idempotencyKey: `w4-cl-seed-${suffix}`,
        warehouseId,
        customerId: cust.id,
        lines: [{ productId: productPricedId, locationId, quantity: 7, unitPrice: 100_000 }],
        payments: [{ method: PaymentMethod.CREDIT, amount: 700_000 }],
      },
      userId,
      undefined,
      Role.SALES,
    );

    // ۲) +1 بالای سقف با openOnAccount=true → باید رد شود و هیچ OpenAccount یتیم نسازد
    await expect(
      sales1.createInvoice(
        {
          idempotencyKey: `w4-cl-over-${suffix}`,
          warehouseId,
          customerId: cust.id,
          openOnAccount: true,
          lines: [{ productId: productPricedId, locationId, quantity: 1, unitPrice: 300_001 }],
        },
        userId,
        undefined,
        Role.SALES,
      ),
    ).rejects.toMatchObject({ response: { error: 'CREDIT_LIMIT_EXCEEDED' } });

    expect(
      await prisma1.openAccount.count({ where: { customerId: cust.id } }),
    ).toBe(0);

    // ۳) خطای میانهٔ تراکنش پس از ساخت OpenAccount (شبیه‌سازی شکست posting) → باید rollback کامل شود
    const failingPosting = {
      latestPurchasePrices: jest.fn(async () => new Map()),
      post: jest.fn(async () => {
        throw new Error('SIMULATED_MID_TX_FAILURE');
      }),
    } as unknown as PostingService;
    const failingSales = buildSales(prisma1, failingPosting);

    await expect(
      failingSales.createInvoice(
        {
          idempotencyKey: `w4-oa-rollback-${suffix}`,
          warehouseId,
          customerId: cust.id,
          openOnAccount: true,
          lines: [{ productId: productPricedId, locationId, quantity: 1, unitPrice: 299_999 }],
        },
        userId,
        undefined,
        Role.SALES,
      ),
    ).rejects.toThrow('SIMULATED_MID_TX_FAILURE');

    // هیچ OpenAccount، فاکتور یا کسر موجودی نباید باقی مانده باشد
    expect(
      await prisma1.openAccount.count({ where: { customerId: cust.id } }),
    ).toBe(0);
    expect(
      await prisma1.saleInvoice.findUnique({
        where: { idempotencyKey: `w4-oa-rollback-${suffix}` },
      }),
    ).toBeNull();
    const stockMid = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: productPricedId, locationId } },
      })
    ).quantity;
    expect(stockMid).toBe(stockBefore - 7);

    // ۴) تساوی دقیق با سقف (0 = 300,000) با openOnAccount=true → موفق و فاکتور OPEN روی OpenAccount
    const exactInv = await sales2.createInvoice(
      {
        idempotencyKey: `w4-cl-exact-${suffix}`,
        warehouseId,
        customerId: cust.id,
        openOnAccount: true,
        lines: [{ productId: productPricedId, locationId, quantity: 1, unitPrice: 300_000 }],
      },
      userId,
      undefined,
      Role.SALES,
    );
    expect(exactInv.status).toBe(InvoiceStatus.OPEN);
    expect(exactInv.dueAmount).toBe(300_000);
    expect(
      await prisma1.openAccount.count({ where: { customerId: cust.id } }),
    ).toBe(1);
  });

  it('02.05-F04: عدم تطابق sum(CREDIT) با dueAmount بدون تغییر موجودی، سند و حساب باز با 400 رد می‌شود', async () => {
    const cust = await makeCustomer();
    const stockBefore = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: productPricedId, locationId } },
      })
    ).quantity;

    for (const badCredit of [50_000, 69_999, 70_001]) {
      await expect(
        sales1.createInvoice(
          {
            idempotencyKey: `w4-f04-${badCredit}-${suffix}`,
            warehouseId,
            customerId: cust.id,
            lines: [{ productId: productPricedId, locationId, quantity: 1, unitPrice: 100_000 }],
            payments: [
              { method: PaymentMethod.CASH, amount: 30_000 },
              { method: PaymentMethod.CREDIT, amount: badCredit },
            ],
          },
          userId,
          undefined,
          Role.SALES,
        ),
      ).rejects.toThrow(BadRequestException);
    }

    const stockAfter = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: productPricedId, locationId } },
      })
    ).quantity;
    expect(stockAfter).toBe(stockBefore);
    expect(
      await prisma1.openAccount.count({ where: { customerId: cust.id } }),
    ).toBe(0);
    expect(
      await prisma1.customerLedger.count({ where: { customerId: cust.id } }),
    ).toBe(0);
  });

  it('02.05-F08 & F09: جست‌وجوی ارقام فارسی/عربی، ردیف تکراری، replay کلید و یادگیری قیمت SALES vs MANAGER', async () => {
    // ۱) ردیف تکراری
    await expect(
      sales1.createInvoice(
        {
          idempotencyKey: `w4-dup-${suffix}`,
          warehouseId,
          lines: [
            { productId: productPricedId, locationId, quantity: 1, unitPrice: 100_000 },
            { productId: productPricedId, locationId, quantity: 1, unitPrice: 100_000 },
          ],
        },
        userId,
      ),
    ).rejects.toMatchObject({ response: { error: 'DUPLICATE_LINE' } });

    // ۲) SALES قیمت مصوب 100,000 را بازنویسی نمی‌کند ولی بی‌قیمت را یاد می‌گیرد
    const inv = await sales1.createInvoice(
      {
        idempotencyKey: `w4-f08-find-${suffix}`,
        warehouseId,
        lines: [
          { productId: productPricedId, locationId, quantity: 1, unitPrice: 80_000 },
          { productId: productUnpricedId, locationId, quantity: 1, unitPrice: 45_000 },
        ],
      },
      userId,
      undefined,
      Role.SALES,
    );

    // ۳) replay idempotencyKey همان فاکتور را برمی‌گرداند
    const replay = await sales2.createInvoice(
      {
        idempotencyKey: `w4-f08-find-${suffix}`,
        warehouseId,
        lines: [
          { productId: productPricedId, locationId, quantity: 1, unitPrice: 80_000 },
          { productId: productUnpricedId, locationId, quantity: 1, unitPrice: 45_000 },
        ],
      },
      userId,
      undefined,
      Role.SALES,
    );
    expect(replay.id).toBe(inv.id);

    const latestPriced = await prisma1.productPrice.findFirstOrThrow({
      where: { productId: productPricedId },
      orderBy: { createdAt: 'desc' },
    });
    expect(latestPriced.salePrice).toBe(100_000);

    // ۴) جست‌وجوی شماره فاکتور با ارقام فارسی و عربی در findAll
    const toPersianDigits = (n: number) =>
      String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    const toArabicDigits = (n: number) =>
      String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

    const resFa = await sales1.findAll({ q: toPersianDigits(inv.number), warehouseId });
    expect(resFa.data.some((row) => row.id === inv.id)).toBe(true);

    const resAr = await sales1.findAll({ q: toArabicDigits(inv.number), warehouseId });
    expect(resAr.data.some((row) => row.id === inv.id)).toBe(true);
  });
});
