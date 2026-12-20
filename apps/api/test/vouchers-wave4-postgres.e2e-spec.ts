import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  FixedAccount,
  InvoiceStatus,
  PaymentMethod,
  Role,
  VoucherSourceType,
} from '@prisma/client';

const FORBIDDEN_DBS = new Set([
  'warehouse_os',
  'warehouse_os_qa',
  'postgres',
  'template0',
  'template1',
]);

function resolveIsolatedUrl(): string {
  const raw = (process.env.DATABASE_URL || '').trim();
  if (!raw) {
    throw new Error('DATABASE_URL must be explicitly set to an isolated test DB');
  }
  const parsed = new URL(raw);
  const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  if (!dbName || FORBIDDEN_DBS.has(dbName.toLowerCase())) {
    throw new Error(`REFUSING TO RUN on forbidden DB "${dbName}"`);
  }
  if (!/(iso|test|stage)/i.test(dbName)) {
    throw new Error(`REFUSING TO RUN on non-isolated DB "${dbName}"`);
  }
  return raw;
}

process.env.WOS_ENV_FILE = '';
process.env.NODE_ENV = 'test';
process.env.SMS_PROVIDER = 'console';
process.env.DATABASE_URL = resolveIsolatedUrl();

import { InventoryOperationService } from '../src/inventory-operation/inventory-operation.service';
import { SystemLocationsService } from '../src/inventory/system-locations.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { EventsGateway } from '../src/realtime/events.gateway';
import { LedgerService } from '../src/sales/ledger.service';
import { PaymentsRecomposeService } from '../src/sales/payments-recompose.service';
import { ReceiptsService } from '../src/sales/receipts.service';
import { ReturnsService } from '../src/sales/returns.service';
import { SalesService } from '../src/sales/sales.service';
import { CHART_OF_ACCOUNTS } from '../src/vouchers/chart-of-accounts';
import { PostingService } from '../src/vouchers/posting.service';
import { ReconciliationService } from '../src/vouchers/reconciliation.service';
import { TrialBalanceService } from '../src/vouchers/trial-balance.service';
import { VouchersController } from '../src/vouchers/vouchers.controller';

jest.setTimeout(90_000);

describe('Domain 01 Wave 4 Real PostgreSQL E2E (01.01-F07, F08, F11, F12, F13)', () => {
  let prisma: PrismaService;
  let posting: PostingService;
  let trialBalance: TrialBalanceService;
  let reconciliation: ReconciliationService;
  let controller: VouchersController;
  let sales: SalesService;
  let receipts: ReceiptsService;
  let recompose: PaymentsRecomposeService;
  let returns: ReturnsService;

  async function cleanAll() {
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "VoucherLine",
        "Voucher",
        "TreasuryTransaction",
        "TreasuryAccount",
        "CustomerLedger",
        "SaleReturnLine",
        "SaleReturn",
        "SaleCorrection",
        "PaymentReversal",
        "ReceiptAllocation",
        "ReceiptPayment",
        "Receipt",
        "CustomerPayout",
        "Cheque",
        "Payment",
        "InventoryLog",
        "Inventory",
        "SaleInvoice",
        "PurchaseInvoice",
        "ProductPrice",
        "Location",
        "LocationType",
        "ProjectPayment",
        "ProjectMilestone",
        "ProjectContract",
        "ProductionOrder",
        "BillOfMaterials",
        "Product",
        "Customer",
        "Supplier",
        "Warehouse",
        "User"
      CASCADE
    `);
  }

  beforeAll(async () => {
    const realtimeStub = { broadcast: jest.fn() };
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [VouchersController],
      providers: [
        PrismaService,
        PostingService,
        TrialBalanceService,
        ReconciliationService,
        LedgerService,
        InventoryOperationService,
        SystemLocationsService,
        ReturnsService,
        ReceiptsService,
        PaymentsRecomposeService,
        SalesService,
        { provide: EventsGateway, useValue: realtimeStub },
      ],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    posting = moduleRef.get(PostingService);
    trialBalance = moduleRef.get(TrialBalanceService);
    reconciliation = moduleRef.get(ReconciliationService);
    controller = moduleRef.get(VouchersController);
    sales = moduleRef.get(SalesService);
    receipts = moduleRef.get(ReceiptsService);
    recompose = moduleRef.get(PaymentsRecomposeService);
    returns = moduleRef.get(ReturnsService);

    await prisma.$connect();
    await prisma.$executeRawUnsafe(
      `CREATE SEQUENCE IF NOT EXISTS "treasury_transaction_seq"`,
    );
  });

  beforeEach(async () => {
    await cleanAll();
  });

  afterAll(async () => {
    await cleanAll();
    await prisma.$disconnect();
  });

  it('01.01-F07: مرزهای روز تهران (+۰۳:۳۰)، نیمه‌شب و اسفند کبیسه و اعتبارسنجی ۴۰۰ ورودی‌ها', async () => {
    const cust = await prisma.customer.create({
      data: { firstName: 'سارا', lastName: 'تهرانی' },
    });

    // ۱۴۰۳ سال کبیسه است: ۲۹ اسفند ۱۴۰۳ = 2025-03-19، ۳۰ اسفند ۱۴۰۳ = 2025-03-20
    // سند الف: 23:59:59.999+03:30 روز 2025-03-19 = 2025-03-19T20:29:59.999Z
    const vDay1End = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-tehran-1',
        idempotencyKey: 'tehran-1',
        createdAt: new Date('2025-03-19T20:29:59.999Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vDay1End.id, account: FixedAccount.CUSTOMERS, amount: 100_000, customerId: cust.id },
        { voucherId: vDay1End.id, account: FixedAccount.SALES, amount: -100_000 },
      ],
    });

    // سند ب: 00:00:00.000+03:30 روز 2025-03-20 (۳۰ اسفند کبیسه) = 2025-03-19T20:30:00.000Z
    const vLeapEsfandStart = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-tehran-2',
        idempotencyKey: 'tehran-2',
        createdAt: new Date('2025-03-19T20:30:00.000Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vLeapEsfandStart.id, account: FixedAccount.CUSTOMERS, amount: 250_000, customerId: cust.id },
        { voucherId: vLeapEsfandStart.id, account: FixedAccount.SALES, amount: -250_000 },
      ],
    });

    // سند ج: 01:00+03:30 روز 2025-03-20 = 2025-03-19T21:30:00.000Z
    const vLeapEsfandNight = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.RECEIPT,
        sourceId: 'rec-tehran-3',
        idempotencyKey: 'tehran-3',
        createdAt: new Date('2025-03-19T21:30:00.000Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vLeapEsfandNight.id, account: FixedAccount.CASH, amount: 40_000 },
        { voucherId: vLeapEsfandNight.id, account: FixedAccount.CUSTOMERS, amount: -40_000, customerId: cust.id },
      ],
    });

    // فیلتر روز اول (2025-03-19 تهران) فقط سند الف را می‌گیرد
    const listDay1 = await controller.list(undefined, undefined, '2025-03-19', '2025-03-19');
    expect(listDay1.data.map((d) => d.id)).toEqual([vDay1End.id]);

    // فیلتر ۳۰ اسفند کبیسه (2025-03-20 تهران) سند ب و ج را می‌گیرد
    const listDay2 = await controller.list(undefined, undefined, '2025-03-20', '2025-03-20');
    expect(listDay2.data.map((d) => d.id)).toEqual([vLeapEsfandNight.id, vLeapEsfandStart.id]);

    // جمع تراز دو روز جدا با بازه کامل برابر است
    const tbDay1 = await controller.getTrialBalance('2025-03-19', '2025-03-19');
    const tbDay2 = await controller.getTrialBalance('2025-03-20', '2025-03-20');
    const tbBoth = await controller.getTrialBalance('2025-03-19', '2025-03-20');

    const custD1 = tbDay1.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;
    const custD2 = tbDay2.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;
    const custBoth = tbBoth.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;

    expect(custD1.periodDebit).toBe(100_000);
    expect(custD1.periodCredit).toBe(0);
    expect(custD2.openingDebitBalance).toBe(100_000);
    expect(custD2.periodDebit).toBe(250_000);
    expect(custD2.periodCredit).toBe(40_000);
    expect(custBoth.periodDebit).toBe(custD1.periodDebit + custD2.periodDebit);
    expect(custBoth.periodCredit).toBe(custD1.periodCredit + custD2.periodCredit);

    // دفتر کل روی ۳۰ اسفند کبیسه: مانده اول دوره ۱۰۰٬۰۰۰ و ۲ گردش طی دوره
    const glDay2 = await controller.getGeneralLedger(FixedAccount.CUSTOMERS, '2025-03-20', '2025-03-20');
    expect(glDay2.openingBalance.amount).toBe(100_000);
    expect(glDay2.entries).toHaveLength(2);
    expect(glDay2.closingBalance.amount).toBe(310_000);

    // اعتبارسنجی ۴۰۰ روی ورودی نامعتبر
    await expect(controller.list(undefined, undefined, 'invalid', undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.list(undefined, undefined, undefined, '2025-02-29')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.list('BOGUS' as VoucherSourceType)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.list(undefined, undefined, '2025-03-20', '2025-03-19')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.getTrialBalance('not-a-date', undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.getTrialBalance('2025-03-20', '2025-03-19')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      controller.getGeneralLedger(FixedAccount.CUSTOMERS, '2025-03-20', '2025-03-19'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.getGeneralLedger(FixedAccount.CUSTOMERS, undefined, 'bad-date'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('01.01-F08: پیوندهای PAYMENT_RECOMPOSE، invoiceId در دفتر کل، قرارداد چندسندی bySource و 404 در نبود سند', async () => {
    const cust = await prisma.customer.create({
      data: { firstName: 'مریم', lastName: 'کاظمی' },
    });
    const wh = await prisma.warehouse.create({
      data: { code: 'WH-F08', name: 'انبار F08' },
    });

    const inv = await prisma.saleInvoice.create({
      data: {
        number: 201,
        customerId: cust.id,
        warehouseId: wh.id,
        status: InvoiceStatus.CONFIRMED,
        subtotal: 300_000,
        total: 300_000,
        paidAmount: 100_000,
        dueAmount: 200_000,
      },
    });
    const ret = await prisma.saleReturn.create({
      data: {
        invoiceId: inv.id,
        warehouseId: wh.id,
        customerId: cust.id,
        refundAmount: 50_000,
        refundMethod: PaymentMethod.CREDIT,
        reason: 'تست',
      },
    });

    // دو سند PAYMENT_RECOMPOSE روی یک فاکتور (منبع چندسندی)
    const vSale = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: inv.id,
        idempotencyKey: 'f08-sale-1',
        createdAt: new Date('2026-04-01T10:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vSale.id, account: FixedAccount.CUSTOMERS, amount: 300_000, customerId: cust.id },
        { voucherId: vSale.id, account: FixedAccount.SALES, amount: -300_000 },
      ],
    });

    const vRec1 = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.PAYMENT_RECOMPOSE,
        sourceId: inv.id,
        idempotencyKey: 'f08-rec-1',
        createdAt: new Date('2026-04-01T11:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vRec1.id, account: FixedAccount.CASH, amount: 100_000 },
        { voucherId: vRec1.id, account: FixedAccount.CUSTOMERS, amount: -100_000, customerId: cust.id },
      ],
    });

    const vRec2 = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.PAYMENT_RECOMPOSE,
        sourceId: inv.id,
        idempotencyKey: 'f08-rec-2',
        createdAt: new Date('2026-04-01T12:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vRec2.id, account: FixedAccount.BANK, amount: 50_000 },
        { voucherId: vRec2.id, account: FixedAccount.CUSTOMERS, amount: -50_000, customerId: cust.id },
      ],
    });

    const vRet = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_RETURN,
        sourceId: ret.id,
        idempotencyKey: 'f08-ret-1',
        createdAt: new Date('2026-04-01T13:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vRet.id, account: FixedAccount.SALES_RETURN, amount: 50_000 },
        { voucherId: vRet.id, account: FixedAccount.CUSTOMERS, amount: -50_000, customerId: cust.id },
      ],
    });

    // سند یتیم برای تست منبع حذف‌شده (فاکتور وجود ندارد)
    const vOrphan = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_RETURN,
        sourceId: 'deleted-return-id',
        idempotencyKey: 'f08-orphan-ret',
        createdAt: new Date('2026-04-01T14:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: vOrphan.id, account: FixedAccount.SALES_RETURN, amount: 10_000 },
        { voucherId: vOrphan.id, account: FixedAccount.CUSTOMERS, amount: -10_000, customerId: cust.id },
      ],
    });

    // ۱. byInvoice شامل SALE_INVOICE و هر دو PAYMENT_RECOMPOSE و SALE_RETURN است و invoiceId دارد
    const byInv = await controller.byInvoice(inv.id);
    expect(byInv.map((v) => v.id)).toEqual([vSale.id, vRec1.id, vRec2.id, vRet.id]);
    for (const v of byInv) {
      expect(v.invoiceId).toBe(inv.id);
    }

    // ۲. GeneralLedgerEntry.invoiceId درست برمی‌گردد و برای منبع حذف‌شده null است
    const gl = await controller.getGeneralLedger(FixedAccount.CUSTOMERS);
    const glSale = gl.entries.find((e) => e.voucherId === vSale.id)!;
    const glRec = gl.entries.find((e) => e.voucherId === vRec2.id)!;
    const glRet = gl.entries.find((e) => e.voucherId === vRet.id)!;
    const glOrphan = gl.entries.find((e) => e.voucherId === vOrphan.id)!;
    expect(glSale.invoiceId).toBe(inv.id);
    expect(glRec.invoiceId).toBe(inv.id);
    expect(glRet.invoiceId).toBe(inv.id);
    expect(glOrphan.invoiceId).toBeNull();

    // ۳. bySource برای منبع چندسندی (PAYMENT_RECOMPOSE) آخرین سند را همراه با vouchers و voucherCount برمی‌گرداند
    const bySrc = await controller.bySource(VoucherSourceType.PAYMENT_RECOMPOSE, inv.id);
    expect(bySrc).not.toBeNull();
    expect(bySrc!.id).toBe(vRec2.id);
    expect(bySrc!.invoiceId).toBe(inv.id);
    expect(bySrc!.voucherCount).toBe(2);
    expect(bySrc!.vouchers.map((v) => v.id)).toEqual([vRec1.id, vRec2.id]);

    // ۴. GET /vouchers/:id در نبود سند NotFoundException (404) می‌اندازد
    await expect(controller.findOne('00000000-0000-4000-8000-000000000999')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('01.01-F11: تجمیع دیتابیسی تراز، cutoff تاریخ toDate و صفحه‌بندی کامل دفتر کل با حفظ مانده شناور', async () => {
    const cust = await prisma.customer.create({
      data: { firstName: 'حسین', lastName: 'مرادی' },
    });

    const dates = [
      '2026-01-05T10:00:00Z', // قبل از بازه (+100,000)
      '2026-02-01T10:00:00Z', // در بازه 1 (+50,000)
      '2026-02-02T10:00:00Z', // در بازه 2 (-20,000)
      '2026-02-03T10:00:00Z', // در بازه 3 (+70,000)
      '2026-02-04T10:00:00Z', // در بازه 4 (-10,000)
      '2026-02-05T10:00:00Z', // در بازه 5 (+30,000)
      '2026-03-01T10:00:00Z', // بعد از toDate (+999,000 — نباید بیاید!)
    ];
    const amounts = [100_000, 50_000, -20_000, 70_000, -10_000, 30_000, 999_000];

    for (let i = 0; i < dates.length; i++) {
      const v = await prisma.voucher.create({
        data: {
          sourceType: VoucherSourceType.SALE_INVOICE,
          sourceId: `inv-f11-${i}`,
          idempotencyKey: `f11-${i}`,
          createdAt: new Date(dates[i]),
        },
      });
      await prisma.voucherLine.createMany({
        data: [
          { voucherId: v.id, account: FixedAccount.CUSTOMERS, amount: amounts[i], customerId: cust.id },
          { voucherId: v.id, account: FixedAccount.SALES, amount: -amounts[i] },
        ],
      });
    }

    // cutoff روی toDate
    const tb = await trialBalance.getTrialBalance({
      from: '2026-02-01',
      to: '2026-02-28',
      includeCustomerDetails: true,
    });
    const custRow = tb.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;
    expect(custRow.openingDebitBalance).toBe(100_000);
    expect(custRow.periodDebit).toBe(150_000);
    expect(custRow.periodCredit).toBe(30_000);
    expect(custRow.closingDebitBalance).toBe(220_000); // 999,000 مارس لحاظ نشده
    expect(tb.customerDetails![0].closingDebitBalance).toBe(220_000);

    // صفحه‌بندی کامل دفتر کل: ۵ ردیف با limit=2 -> صفحات ۱ (۲ ردیف)، ۲ (۲ ردیف)، ۳ (۱ ردیف)، ۴ (خالی)
    const p1 = await trialBalance.getGeneralLedger(FixedAccount.CUSTOMERS, {
      from: '2026-02-01',
      to: '2026-02-28',
      page: 1,
      limit: 2,
    });
    const p2 = await trialBalance.getGeneralLedger(FixedAccount.CUSTOMERS, {
      from: '2026-02-01',
      to: '2026-02-28',
      page: 2,
      limit: 2,
    });
    const p3 = await trialBalance.getGeneralLedger(FixedAccount.CUSTOMERS, {
      from: '2026-02-01',
      to: '2026-02-28',
      page: 3,
      limit: 2,
    });
    const p4 = await trialBalance.getGeneralLedger(FixedAccount.CUSTOMERS, {
      from: '2026-02-01',
      to: '2026-02-28',
      page: 4,
      limit: 2,
    });

    expect(p1.meta).toEqual({ total: 5, page: 1, limit: 2, totalPages: 3 });
    expect(p1.entries.map((e) => e.runningBalance)).toEqual([150_000, 130_000]);
    expect(p2.entries.map((e) => e.runningBalance)).toEqual([200_000, 190_000]);
    expect(p3.entries.map((e) => e.runningBalance)).toEqual([220_000]);
    expect(p4.entries).toEqual([]);

    // جمع کل دوره و مانده پایان دوره روی همه صفحات ثابت و دقیق است
    for (const p of [p1, p2, p3, p4]) {
      expect(p.openingBalance.amount).toBe(100_000);
      expect(p.periodTotals).toEqual({ debit: 150_000, credit: 30_000 });
      expect(p.closingBalance.amount).toBe(220_000);
    }
  });

  it('01.01-F12: شرح کدینگ INVENTORY و COGS با منطق آخرین قیمت خرید و CUSTOMERS با تفکیک افتتاحیه هم‌خوان است', () => {
    const allMoeins = CHART_OF_ACCOUNTS.flatMap((g) => g.kols.flatMap((k) => k.moeins));
    const invMoein = allMoeins.find((m) => m.fixedAccount === FixedAccount.INVENTORY)!;
    const cogsMoein = allMoeins.find((m) => m.fixedAccount === FixedAccount.COGS)!;
    const custMoein = allMoeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;

    expect(invMoein.description).not.toMatch(/میانگین|FIFO/i);
    expect(cogsMoein.description).not.toMatch(/میانگین|FIFO/i);
    expect(invMoein.description).toContain('آخرین قیمت خرید');
    expect(cogsMoein.description).toContain('آخرین قیمت خرید');
    expect(custMoein.description).toContain('افتتاحیه');
  });

  it('01.01-F13: چرخه کامل واقعی (فروش -> رسید -> اصلاح پرداخت -> مرجوعی -> ابطال فاکتور دوم -> سند دستی -> معکوس -> هم‌زمانی) با تطبیق سبز', async () => {
    const user = await prisma.user.create({
      data: { username: 'mgr_e2e', password: 'x', fullName: 'مدیر تست', role: Role.MANAGER },
    });
    const wh = await prisma.warehouse.create({ data: { code: 'WH-LC', name: 'انبار چرخه' } });
    const locType = await prisma.locationType.create({
      data: { warehouseId: wh.id, name: 'قفسه', depth: 1 },
    });
    const loc = await prisma.location.create({
      data: {
        warehouseId: wh.id,
        typeId: locType.id,
        code: 'A1',
        name: 'قفسه A1',
        path: 'A1',
        depth: 1,
        barcode: 'LOC-A1',
      },
    });
    const prod = await prisma.product.create({
      data: { name: 'لنت ترمز تست', sku: 'SKU-LC-1' },
    });
    await prisma.productPrice.create({
      data: { productId: prod.id, purchasePrice: 60_000, salePrice: 100_000 },
    });
    await prisma.inventory.create({
      data: { productId: prod.id, locationId: loc.id, quantity: 20 },
    });
    const cust = await prisma.customer.create({
      data: { firstName: 'امیر', lastName: 'حسینی' },
    });
    const cashAcc = await prisma.treasuryAccount.create({
      data: { name: 'صندوق چرخه', type: 'CASH_DESK', balance: 0, isActive: true },
    });
    // افتتاحیه خزانه با سند دستی تا تطبیق خزانه هم صفر شود
    await controller.createManual(
      {
        idempotencyKey: 'lc-opening',
        note: 'موجودی اولیه صندوق',
        lines: [
          { account: FixedAccount.CASH, debit: 5_000_000, credit: 0, treasuryAccountId: cashAcc.id },
          { account: FixedAccount.OPENING_BALANCE, debit: 0, credit: 5_000_000 },
        ],
      },
      { user: { userId: user.id } },
    );

    // ۱. فروش اول: ۳ عدد × ۱۰۰٬۰۰۰ = ۳۰۰٬۰۰۰ (۱۰۰٬۰۰۰ نقد + ۲۰۰٬۰۰۰ نسیه)
    const inv1 = await sales.createInvoice(
      {
        idempotencyKey: 'lc-sale-1',
        warehouseId: wh.id,
        customerId: cust.id,
        lines: [{ productId: prod.id, locationId: loc.id, quantity: 3, unitPrice: 100_000 }],
        payments: [
          { method: PaymentMethod.CASH, amount: 100_000, treasuryAccountId: cashAcc.id },
          { method: PaymentMethod.CREDIT, amount: 200_000 },
        ],
      },
      user.id,
      undefined,
      Role.MANAGER,
    );

    // ۲. رسید از مشتری بابت ۱۰۰٬۰۰۰ نقد
    await receipts.create(
      {
        idempotencyKey: 'lc-receipt-1',
        customerId: cust.id,
        payments: [{ method: PaymentMethod.CASH, amount: 100_000, treasuryAccountId: cashAcc.id }],
      },
      user.id,
    );

    // ۳. فروش دوم نقدی و اصلاح نحوه پرداخت آن (نقد -> نصف نقد + نصف نسیه)
    const inv2 = await sales.createInvoice(
      {
        idempotencyKey: 'lc-sale-2',
        warehouseId: wh.id,
        customerId: cust.id,
        lines: [{ productId: prod.id, locationId: loc.id, quantity: 2, unitPrice: 100_000 }],
        payments: [{ method: PaymentMethod.CASH, amount: 200_000, treasuryAccountId: cashAcc.id }],
      },
      user.id,
      undefined,
      Role.MANAGER,
    );
    await recompose.recompose(
      inv2.id,
      {
        idempotencyKey: 'lc-recompose-2',
        payments: [
          { method: PaymentMethod.CASH, amount: 100_000 },
          { method: PaymentMethod.CREDIT, amount: 100_000 },
        ],
      },
      user.id,
      Role.MANAGER,
    );

    // ۴. مرجوعی ۱ عدد از فاکتور اول به حساب (CREDIT)
    const inv1SaleLog = await prisma.inventoryLog.findFirstOrThrow({
      where: { invoiceId: inv1.id, action: 'SALE' },
    });
    await returns.createReturn(
      {
        idempotencyKey: 'lc-ret-1',
        invoiceId: inv1.id,
        refundMethod: PaymentMethod.CREDIT,
        reason: 'مازاد سفارش',
        lines: [{ saleLogId: inv1SaleLog.id, quantity: 1, restock: true }],
      },
      user.id,
      Role.MANAGER,
    );

    // ۵. ابطال فاکتور دوم
    await sales.cancelInvoice(inv2.id, 'انصراف مشتری', user.id);

    // ۶. سند دستی و معکوس‌سازی آن + هم‌زمانی idempotency
    const manualDto = {
      idempotencyKey: 'lc-manual-concurrent',
      note: 'هزینه پیک',
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, debit: 40_000, credit: 0 },
        { account: FixedAccount.CASH, debit: 0, credit: 40_000, treasuryAccountId: cashAcc.id },
      ],
    };
    const [man1, man2] = await Promise.all([
      controller.createManual(manualDto, { user: { userId: user.id } }),
      controller.createManual(manualDto, { user: { userId: user.id } }),
    ]);
    expect(man1.id).toBe(man2.id);

    const revResults = await Promise.allSettled([
      controller.reverseManual(man1.id, { note: 'اصلاح' }, { user: { userId: user.id } }),
      controller.reverseManual(man1.id, { note: 'اصلاح' }, { user: { userId: user.id } }),
    ]);
    expect(revResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(revResults.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect((revResults.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );

    // ۷. بررسی byInvoice برای فاکتور دوم (شامل SALE_INVOICE، PAYMENT_RECOMPOSE و SALE_CANCEL)
    const inv2Vouchers = await controller.byInvoice(inv2.id);
    expect(inv2Vouchers.map((v) => v.sourceType)).toEqual([
      VoucherSourceType.SALE_INVOICE,
      VoucherSourceType.PAYMENT_RECOMPOSE,
      VoucherSourceType.SALE_CANCEL,
    ]);

    // ۸. بررسی نهایی تراز آزمایشی و تطبیق کامل روی PostgreSQL واقعی
    const tb = await controller.getTrialBalance();
    expect(tb.isBalanced).toBe(true);
    expect(tb.totals.totalClosingDebitBalance).toBe(tb.totals.totalClosingCreditBalance);

    const recon = await reconciliation.reconcile();
    expect(recon.journal.unbalanced).toBe(0);
    expect(recon.customers.every((c) => Math.abs(c.difference) < 0.5)).toBe(true);
    expect(recon.treasuryAccounts.every((t) => Math.abs(t.difference) < 0.5)).toBe(true);
    expect(recon.coverage.every((c) => c.ok)).toBe(true);
    expect(recon.ok).toBe(true);
  });
});
