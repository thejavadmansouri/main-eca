import 'reflect-metadata';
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

describe('Wave 3 Domain 02 Real PostgreSQL Tests (02.05-F01, 02.05-F05)', () => {
  let prisma1: PrismaService;
  let prisma2: PrismaService;
  let sales1: SalesService;
  let sales2: SalesService;

  const suffix = Date.now().toString(36);
  let warehouseId = '';
  let locationId = '';
  let customerId = '';
  let pricedProductId = '';
  let unpricedProductId = '';
  let swapNewProductId = '';
  let userId = '';

  function buildSales(prisma: PrismaService) {
    const noopRealtime = { broadcast: jest.fn() } as any;
    const operation = new InventoryOperationService(prisma, noopRealtime);
    const ledger = new LedgerService(prisma);
    const systemLocations = new SystemLocationsService();
    const posting = new PostingService(prisma);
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

  beforeAll(async () => {
    prisma1 = new PrismaService();
    prisma2 = new PrismaService();
    await Promise.all([prisma1.$connect(), prisma2.$connect()]);

    sales1 = buildSales(prisma1);
    sales2 = buildSales(prisma2);

    const user = await prisma1.user.create({
      data: {
        username: `w3t02_user_${suffix}`,
        password: 'test-hash-not-used',
        fullName: 'تست فروش',
        role: Role.MANAGER,
      },
    });
    userId = user.id;

    const wh = await prisma1.warehouse.create({
      data: {
        name: `انبار تست ${suffix}`,
        code: `W3T02-${suffix}`,
      },
    });
    warehouseId = wh.id;

    const locType = await prisma1.locationType.create({
      data: {
        warehouseId,
        name: 'قفسه',
        depth: 1,
      },
    });

    const loc = await prisma1.location.create({
      data: {
        warehouseId,
        typeId: locType.id,
        name: 'قفسه A1',
        code: `A1-${suffix}`,
        barcode: `LOC-W3-${suffix}`,
        path: `W3T02-${suffix} > A1`,
        depth: 1,
      },
    });
    locationId = loc.id;

    const customer = await prisma1.customer.create({
      data: {
        firstName: 'تست',
        lastName: suffix,
        searchName: `تست ${suffix}`,
      },
    });
    customerId = customer.id;

    const p1 = await prisma1.product.create({
      data: {
        name: `کالای قیمت‌دار ${suffix}`,
        sku: `W3-P1-${suffix}`,
        searchTokens: ['w3', 'p1', suffix],
        unit: 'عدد',
      },
    });
    pricedProductId = p1.id;
    await prisma1.productPrice.create({
      data: {
        productId: pricedProductId,
        salePrice: 500_000,
        purchasePrice: 300_000,
      },
    });

    const p2 = await prisma1.product.create({
      data: {
        name: `کالای بی‌قیمت ${suffix}`,
        sku: `W3-P2-${suffix}`,
        searchTokens: ['w3', 'p2', suffix],
        unit: 'عدد',
      },
    });
    unpricedProductId = p2.id;

    const p3 = await prisma1.product.create({
      data: {
        name: `کالای تعویض ${suffix}`,
        sku: `W3-P3-${suffix}`,
        searchTokens: ['w3', 'p3', suffix],
        unit: 'عدد',
      },
    });
    swapNewProductId = p3.id;
    await prisma1.productPrice.create({
      data: {
        productId: swapNewProductId,
        salePrice: 200_000,
        purchasePrice: 120_000,
      },
    });

    await prisma1.inventory.createMany({
      data: [
        { productId: pricedProductId, locationId, quantity: 100 },
        { productId: unpricedProductId, locationId, quantity: 100 },
        { productId: swapNewProductId, locationId, quantity: 100 },
      ],
    });
  });

  afterAll(async () => {
    // پاک‌سازی کامل داده‌های ایزوله همین تست
    const invs = await prisma1.saleInvoice.findMany({
      where: { warehouseId },
      select: { id: true },
    });
    const invIds = invs.map((i) => i.id);
    if (invIds.length) {
      const rets = await prisma1.saleReturn.findMany({
        where: { invoiceId: { in: invIds } },
        select: { id: true },
      });
      const retIds = rets.map((r) => r.id);
      if (retIds.length) {
        await prisma1.saleReturnLine.deleteMany({ where: { returnId: { in: retIds } } });
        await prisma1.saleReturn.deleteMany({ where: { id: { in: retIds } } });
      }
      await prisma1.payment.deleteMany({ where: { invoiceId: { in: invIds } } });
      await prisma1.customerLedger.deleteMany({ where: { invoiceId: { in: invIds } } });
      const vouchers = await prisma1.voucher.findMany({
        where: { sourceId: { in: [...invIds, ...retIds] } },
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

    const productIds = [pricedProductId, unpricedProductId, swapNewProductId].filter(Boolean);
    if (productIds.length) {
      await prisma1.inventoryLog.deleteMany({ where: { productId: { in: productIds } } });
      await prisma1.inventory.deleteMany({ where: { productId: { in: productIds } } });
      await prisma1.productPrice.deleteMany({ where: { productId: { in: productIds } } });
      await prisma1.product.deleteMany({ where: { id: { in: productIds } } });
    }
    if (customerId) {
      await prisma1.customerLedger.deleteMany({ where: { customerId } });
      await prisma1.customer.deleteMany({ where: { id: customerId } });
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

  it('02.05-F01: دو اتصال هم‌زمان و بازپخش createInvoice با یک idempotencyKey فقط یک فاکتور، یک کسر موجودی و یک سند می‌سازند', async () => {
    const idem = `pg-inv-race-${suffix}`;
    const beforeQty = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: pricedProductId, locationId } },
      })
    ).quantity;

    const dto = {
      idempotencyKey: idem,
      warehouseId,
      customerId,
      lines: [
        {
          productId: pricedProductId,
          locationId,
          quantity: 3,
          unitPrice: 500_000,
        },
      ],
      payments: [{ method: PaymentMethod.CREDIT, amount: 1_500_000 }],
    };

    const [r1, r2] = await Promise.all([
      (sales1.createInvoice as any)(dto, userId, undefined, Role.MANAGER),
      (sales2.createInvoice as any)(dto, userId, undefined, Role.MANAGER),
    ]);

    expect(r1.id).toBe(r2.id);

    // بازپخش متوالی (شبیه‌سازی رفرش یا retry بعد از 504)
    const r3 = await (sales1.createInvoice as any)(dto, userId, undefined, Role.MANAGER);
    expect(r3.id).toBe(r1.id);

    const invoices = await prisma1.saleInvoice.findMany({
      where: { idempotencyKey: idem },
    });
    expect(invoices).toHaveLength(1);

    const logs = await prisma1.inventoryLog.findMany({
      where: { invoiceId: r1.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].quantity).toBe(3);

    const afterQty = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: pricedProductId, locationId } },
      })
    ).quantity;
    expect(afterQty).toBe(beforeQty - 3);

    const ledgerEntries = await prisma1.customerLedger.findMany({
      where: { invoiceId: r1.id },
    });
    expect(ledgerEntries).toHaveLength(1);
    expect(ledgerEntries[0].amount).toBe(1_500_000);

    // تست هم‌زمانی قطعی با قفل واقعی دو اتصال روی همان idempotencyKey (مسیر P2002):
    // اتصال ۱ فاکتور را داخل تراکنش می‌سازد ولی پیش از commit صبر می‌کند؛
    // اتصال ۲ هم‌زمان با همان کلید می‌آید، پشت قفل ایندکس یکتا منتظر می‌ماند،
    // پس از commit اتصال ۱ خطای P2002 می‌گیرد و باید همان فاکتور اول را برگرداند.
    const barrierIdem = `pg-inv-barrier-${suffix}`;
    const barrierDto = { ...dto, idempotencyKey: barrierIdem };
    let conn1InTx!: () => void;
    const conn1Ready = new Promise<void>((res) => {
      conn1InTx = res;
    });
    const conn1TxPromise = prisma1.$transaction(async (tx) => {
      const invId = await (sales1.createInvoice as any)(
        barrierDto,
        userId,
        tx,
        Role.MANAGER,
      );
      conn1InTx();
      await new Promise((r) => setTimeout(r, 150));
      return invId;
    });
    await conn1Ready;
    const [b1Id, b2] = await Promise.all([
      conn1TxPromise,
      (sales2.createInvoice as any)(barrierDto, userId, undefined, Role.MANAGER),
    ]);
    expect(b2.id).toBe(b1Id);
    expect(
      await prisma1.saleInvoice.count({ where: { idempotencyKey: barrierIdem } }),
    ).toBe(1);
    const afterBarrierQty = (
      await prisma1.inventory.findUniqueOrThrow({
        where: { productId_locationId: { productId: pricedProductId, locationId } },
      })
    ).quantity;
    expect(afterBarrierQty).toBe(beforeQty - 6);
  });

  it('02.05-F01: دو اتصال هم‌زمان و بازپخش createNetSale با یک idempotencyKey فقط یک تعویض ثبت می‌کنند', async () => {
    // ابتدا یک فاکتور نقدی مبدأ ثبت می‌کنیم
    const src = await (sales1.createInvoice as any)(
      {
        idempotencyKey: `pg-net-src-${suffix}`,
        warehouseId,
        customerId,
        lines: [
          {
            productId: pricedProductId,
            locationId,
            quantity: 2,
            unitPrice: 500_000,
          },
        ],
        payments: [{ method: PaymentMethod.CASH, amount: 1_000_000 }],
      },
      userId,
      undefined,
      Role.MANAGER,
    );

    const srcLine = await prisma1.inventoryLog.findFirstOrThrow({
      where: { invoiceId: src.id },
    });

    const netIdem = `pg-net-race-${suffix}`;
    const netDto = {
      idempotencyKey: netIdem,
      warehouseId,
      customerId,
      refundMethod: PaymentMethod.CASH,
      reason: 'تعویض هم‌زمان',
      returns: [
        {
          invoiceId: src.id,
          lines: [{ saleLogId: srcLine.id, quantity: 1, restock: true }],
        },
      ],
      lines: [
        {
          productId: swapNewProductId,
          locationId,
          quantity: 3,
          unitPrice: 200_000,
        },
      ],
      payments: [{ method: PaymentMethod.CASH, amount: 600_000 }],
    };

    const [n1, n2] = await Promise.all([
      sales1.createNetSale(netDto as any, userId, Role.MANAGER),
      sales2.createNetSale(netDto as any, userId, Role.MANAGER),
    ]);

    expect(n1.invoice.id).toBe(n2.invoice.id);
    expect(n1.returns).toHaveLength(1);
    expect(n2.returns).toHaveLength(1);

    const replayed = await sales1.createNetSale(netDto as any, userId, Role.MANAGER);
    expect(replayed.invoice.id).toBe(n1.invoice.id);

    const netInvoices = await prisma1.saleInvoice.findMany({
      where: { idempotencyKey: netIdem },
    });
    expect(netInvoices).toHaveLength(1);

    const netReturns = await prisma1.saleReturn.findMany({
      where: { operationKey: `net:${netIdem}` },
    });
    expect(netReturns).toHaveLength(1);
  });

  it('02.05-F05: نقش SALES قیمت مصوب کاتالوگ را بازنویسی نمی‌کند ولی روی فاکتور خودش اعمال می‌شود، برای بی‌قیمت یاد می‌گیرد، و MANAGER/ابطال/تخفیف سازگارند', async () => {
    // ۱) SALES روی کالای دارای قیمت مصوب ۵۰۰٬۰۰۰ با قیمت دستی ۴۲۰٬۰۰۰ + تخفیف ۱۰٬۰۰۰
    const salesInv = await (sales1.createInvoice as any)(
      {
        idempotencyKey: `pg-f05-sales-${suffix}`,
        warehouseId,
        lines: [
          {
            productId: pricedProductId,
            locationId,
            quantity: 1,
            unitPrice: 420_000,
            discount: 10_000,
          },
          {
            productId: unpricedProductId,
            locationId,
            quantity: 1,
            unitPrice: 250_000,
          },
        ],
      },
      userId,
      undefined,
      Role.SALES,
    );

    // فاکتور با قیمت دستی ثبت شده (420_000 - 10_000 + 250_000 = 660_000)
    expect(salesInv.total).toBe(660_000);

    // قیمت رسمی کالای قیمت‌دار نباید تغییر کرده باشد
    const latestPricedAfterSales = await prisma1.productPrice.findFirstOrThrow({
      where: { productId: pricedProductId },
      orderBy: { createdAt: 'desc' },
    });
    expect(latestPricedAfterSales.salePrice).toBe(500_000);

    // کالای بی‌قیمت باید قیمت اولیه‌اش را یاد گرفته باشد
    const latestUnpricedAfterSales = await prisma1.productPrice.findFirstOrThrow({
      where: { productId: unpricedProductId },
      orderBy: { createdAt: 'desc' },
    });
    expect(latestUnpricedAfterSales.salePrice).toBe(250_000);

    // ۲) MANAGER قیمت رسمی کاتالوگ را به ۴۶۰٬۰۰۰ تغییر می‌دهد
    const mgrInv = await (sales1.createInvoice as any)(
      {
        idempotencyKey: `pg-f05-mgr-${suffix}`,
        warehouseId,
        lines: [
          {
            productId: pricedProductId,
            locationId,
            quantity: 1,
            unitPrice: 460_000,
          },
        ],
      },
      userId,
      undefined,
      Role.MANAGER,
    );

    const latestPricedAfterMgr = await prisma1.productPrice.findFirstOrThrow({
      where: { productId: pricedProductId },
      orderBy: { createdAt: 'desc' },
    });
    expect(latestPricedAfterMgr.salePrice).toBe(460_000);

    // ۳) ابطال فاکتور MANAGER وضعیت فاکتور را CANCELLED می‌کند و تاریخچه قیمت را خراب نمی‌کند
    const cancelled = await sales1.cancelInvoice(mgrInv.id, 'تست ابطال', userId);
    expect(cancelled?.status).toBe(InvoiceStatus.CANCELLED);
    const pricesCount = await prisma1.productPrice.count({
      where: { productId: pricedProductId },
    });
    expect(pricesCount).toBe(2);
  });
});
