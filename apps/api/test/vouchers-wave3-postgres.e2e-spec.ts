import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  FixedAccount,
  InvoiceStatus,
  PaymentMethod,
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

import { PrismaService } from '../src/prisma/prisma.service';
import { PostingService } from '../src/vouchers/posting.service';
import { ReconciliationService } from '../src/vouchers/reconciliation.service';
import { TrialBalanceService } from '../src/vouchers/trial-balance.service';
import { VouchersController } from '../src/vouchers/vouchers.controller';

jest.setTimeout(60_000);

describe('Domain 01 Wave 3 Real PostgreSQL E2E (01.01-F01..F06, F10)', () => {
  let prisma: PrismaService;
  let posting: PostingService;
  let trialBalance: TrialBalanceService;
  let reconciliation: ReconciliationService;
  let controller: VouchersController;

  async function cleanAccountingTables() {
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "VoucherLine",
        "Voucher",
        "TreasuryTransaction",
        "TreasuryAccount",
        "CustomerLedger",
        "SaleReturn",
        "SaleCorrection",
        "PaymentReversal",
        "ReceiptAllocation",
        "ReceiptPayment",
        "Receipt",
        "CustomerPayout",
        "Cheque",
        "Payment",
        "SaleInvoice",
        "PurchaseInvoice",
        "ProjectPayment",
        "ProjectMilestone",
        "ProjectContract",
        "ProductionOrder",
        "BillOfMaterials",
        "Product",
        "Customer",
        "Supplier",
        "Warehouse"
      CASCADE
    `);
  }

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [VouchersController],
      providers: [
        PrismaService,
        PostingService,
        TrialBalanceService,
        ReconciliationService,
      ],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    posting = moduleRef.get(PostingService);
    trialBalance = moduleRef.get(TrialBalanceService);
    reconciliation = moduleRef.get(ReconciliationService);
    controller = moduleRef.get(VouchersController);

    await prisma.$connect();
    await prisma.$executeRawUnsafe(
      `CREATE SEQUENCE IF NOT EXISTS "treasury_transaction_seq"`,
    );
  });

  beforeEach(async () => {
    await cleanAccountingTables();
  });

  afterAll(async () => {
    await cleanAccountingTables();
    await prisma.$disconnect();
  });

  it('01.01-F05: دو تراکنش هم‌زمان PostingService.post و createManual با idempotencyKey یکسان، یک سند و یک اثر خزانه می‌سازند', async () => {
    const bank = await prisma.treasuryAccount.create({
      data: {
        name: 'بانک هم‌زمانی',
        type: 'BANK',
        balance: 5_000_000,
        isActive: true,
      },
    });

    // ۱. هم‌زمانی واقعی در PostingService.post
    const postPayload = {
      sourceType: VoucherSourceType.MANUAL,
      sourceId: '11111111-1111-4111-8111-111111111111',
      idempotencyKey: 'pg-race-post-1',
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, amount: 100_000 },
        { account: FixedAccount.CASH, amount: -100_000 },
      ],
      note: 'تست همزمانی پستینگ',
    };

    const [p1, p2] = await Promise.all([
      prisma.$transaction((tx) => posting.post(tx, postPayload)),
      prisma.$transaction((tx) => posting.post(tx, postPayload)),
    ]);

    expect(p1.id).toBe(p2.id);
    expect(p1.number).toBe(p2.number);
    const vouchersCount = await prisma.voucher.count({
      where: { idempotencyKey: 'pg-race-post-1' },
    });
    expect(vouchersCount).toBe(1);
    const linesCount = await prisma.voucherLine.count({
      where: { voucherId: p1.id },
    });
    expect(linesCount).toBe(2);

    // ۲. هم‌زمانی واقعی در createManual همراه با خزانه
    const manualDto = {
      idempotencyKey: 'pg-race-manual-1',
      note: 'برداشت هزینه هم‌زمان',
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, debit: 250_000, credit: 0 },
        {
          account: FixedAccount.BANK,
          debit: 0,
          credit: 250_000,
          treasuryAccountId: bank.id,
        },
      ],
    };

    const [m1, m2] = await Promise.all([
      controller.createManual(manualDto, { user: { userId: 'u-1' } }),
      controller.createManual(manualDto, { user: { userId: 'u-1' } }),
    ]);

    expect(m1.id).toBe(m2.id);
    const updatedBank = await prisma.treasuryAccount.findUniqueOrThrow({
      where: { id: bank.id },
    });
    expect(updatedBank.balance).toBe(4_750_000);

    const txs = await prisma.treasuryTransaction.findMany({
      where: { voucherId: m1.id },
    });
    expect(txs).toHaveLength(1);
    expect(txs[0].amount).toBe(250_000);

    // ۳. همان کلید با محتوای متفاوت -> 409 ConflictException
    await expect(
      controller.createManual({
        idempotencyKey: 'pg-race-manual-1',
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 999_000, credit: 0 },
          { account: FixedAccount.BANK, debit: 0, credit: 999_000, treasuryAccountId: bank.id },
        ],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('01.01-F02 & F10: قواعد حساب کنترلی، هم‌نوعی خزانه و معکوس‌سازی اتمیک و ضدهم‌زمانی سند دستی', async () => {
    const cashAcc = await prisma.treasuryAccount.create({
      data: { name: 'صندوق مرکزی', type: 'CASH_DESK', balance: 0, isActive: true },
    });
    const bankAcc = await prisma.treasuryAccount.create({
      data: { name: 'بانک صادرات', type: 'BANK', balance: 0, isActive: true },
    });
    // افتتاحیه با سند دستی متوازن تا تطبیق از صفر تا صد واقعی باشد
    await controller.createManual({
      note: 'موجودی اولیه صندوق',
      lines: [
        { account: FixedAccount.CASH, debit: 1_000_000, credit: 0, treasuryAccountId: cashAcc.id },
        { account: FixedAccount.OPENING_BALANCE, debit: 0, credit: 1_000_000 },
      ],
    });

    // رد حساب کنترلی
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.CUSTOMERS, debit: 50_000, credit: 0 },
          { account: FixedAccount.CASH, debit: 0, credit: 50_000 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // رد عدم تطابق نوع خزانه (BANK روی خط CASH)
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 50_000, credit: 0 },
          { account: FixedAccount.CASH, debit: 0, credit: 50_000, treasuryAccountId: bankAcc.id },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // ثبت معتبر سند دستی روی صندوق
    const created = await controller.createManual({
      note: 'خرید لوازم مصرفی',
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, debit: 300_000, credit: 0 },
        { account: FixedAccount.CASH, debit: 0, credit: 300_000, treasuryAccountId: cashAcc.id },
      ],
    });

    let cashAfterCreate = await prisma.treasuryAccount.findUniqueOrThrow({ where: { id: cashAcc.id } });
    expect(cashAfterCreate.balance).toBe(700_000);

    // هم‌زمانی ابطال (فقط یکی موفق می‌شود، دومی ConflictException می‌گیرد)
    const revResults = await Promise.allSettled([
      controller.reverseManual(created.id, { note: 'اشتباه ثبت' }),
      controller.reverseManual(created.id, { note: 'اشتباه ثبت' }),
    ]);

    const fulfilled = revResults.filter((r) => r.status === 'fulfilled');
    const rejected = revResults.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);

    const reversalVoucher = (fulfilled[0] as PromiseFulfilledResult<any>).value;
    expect(reversalVoucher.reversesVoucherId).toBe(created.id);

    cashAfterCreate = await prisma.treasuryAccount.findUniqueOrThrow({ where: { id: cashAcc.id } });
    expect(cashAfterCreate.balance).toBe(1_000_000);

    const recon = await reconciliation.reconcile();
    expect(recon.ok).toBe(true);
    expect(recon.treasuryAccounts.find((t) => t.id === cashAcc.id)?.difference).toBe(0);
  });

  it('01.01-F01 & F04: تراز ۸ ستونی و فیلتر مشتری REFUND_PAYABLE روی PostgreSQL واقعی', async () => {
    const custA = await prisma.customer.create({
      data: { firstName: 'زهرا', lastName: 'احمدی' },
    });
    const custB = await prisma.customer.create({
      data: { firstName: 'رضا', lastName: 'کریمی' },
    });

    // سندهای قبل از دوره (بدهکار ۱۵۰٬۰۰۰ و بستانکار ۱۰۰٬۰۰۰ روی CUSTOMERS)
    const v1 = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-pg-1',
        idempotencyKey: 'pg-tb-1',
        createdAt: new Date('2026-01-10T10:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: v1.id, account: FixedAccount.CUSTOMERS, amount: 150_000, customerId: custA.id },
        { voucherId: v1.id, account: FixedAccount.SALES, amount: -150_000 },
      ],
    });

    const v2 = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.RECEIPT,
        sourceId: 'rec-pg-1',
        idempotencyKey: 'pg-tb-2',
        createdAt: new Date('2026-01-20T10:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: v2.id, account: FixedAccount.CASH, amount: 100_000 },
        { voucherId: v2.id, account: FixedAccount.CUSTOMERS, amount: -100_000, customerId: custA.id },
      ],
    });

    // سند طی دوره (۲۰٬۰۰۰ بدهکار CUSTOMERS + خط REFUND_PAYABLE برای دو مشتری)
    const v3 = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-pg-2',
        idempotencyKey: 'pg-tb-3',
        createdAt: new Date('2026-02-05T10:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: v3.id, account: FixedAccount.CUSTOMERS, amount: 20_000, customerId: custA.id },
        { voucherId: v3.id, account: FixedAccount.SALES, amount: -20_000 },
      ],
    });

    const v4 = await prisma.voucher.create({
      data: {
        sourceType: VoucherSourceType.SALE_CANCEL,
        sourceId: 'inv-pg-c1',
        idempotencyKey: 'pg-tb-4',
        createdAt: new Date('2026-02-06T10:00:00Z'),
      },
    });
    await prisma.voucherLine.createMany({
      data: [
        { voucherId: v4.id, account: FixedAccount.REFUND_PAYABLE, amount: -40_000, customerId: custA.id },
        { voucherId: v4.id, account: FixedAccount.REFUND_PAYABLE, amount: -60_000, customerId: custB.id },
        { voucherId: v4.id, account: FixedAccount.SALES, amount: 100_000 },
      ],
    });

    const tb = await trialBalance.getTrialBalance({
      from: '2026-02-01T00:00:00Z',
      to: '2026-02-28T23:59:59Z',
      includeCustomerDetails: true,
    });

    expect(tb.isBalanced).toBe(true);
    for (const row of [...tb.moeins, ...tb.kols, ...tb.groups]) {
      expect(row.openingDebitBalance + row.periodDebit).toBe(row.cumulativeDebit);
      expect(row.openingCreditBalance + row.periodCredit).toBe(row.cumulativeCredit);
    }

    const custMoein = tb.moeins.find((m) => m.fixedAccount === FixedAccount.CUSTOMERS)!;
    expect(custMoein.openingDebitBalance).toBe(50_000);
    expect(custMoein.periodDebit).toBe(20_000);
    expect(custMoein.cumulativeDebit).toBe(70_000);

    const custADetail = tb.customerDetails!.find((c) => c.customerId === custA.id)!;
    expect(custADetail.openingDebitBalance).toBe(50_000);
    expect(custADetail.periodDebit).toBe(20_000);
    expect(custADetail.cumulativeDebit).toBe(70_000);

    const glRefundA = await trialBalance.getGeneralLedger(FixedAccount.REFUND_PAYABLE, {
      customerId: custA.id,
    });
    expect(glRefundA.entries).toHaveLength(1);
    expect(glRefundA.entries[0].counterparty?.id).toBe(custA.id);
    expect(glRefundA.closingBalance.amount).toBe(-40_000);
  });

  it('01.01-F06: تطبیق bijection روی sourceId و کشف قرارداد بدون سند پس از cutover روی PostgreSQL واقعی', async () => {
    const cust = await prisma.customer.create({
      data: { firstName: 'مینا', lastName: 'صادقی' },
    });
    const warehouse = await prisma.warehouse.create({
      data: { code: 'WH-TEST', name: 'انبار تست' },
    });

    const inv1 = await prisma.saleInvoice.create({
      data: {
        number: 101,
        customerId: cust.id,
        warehouseId: warehouse.id,
        status: InvoiceStatus.CONFIRMED,
        subtotal: 50_000,
        total: 50_000,
        paidAmount: 50_000,
        dueAmount: 0,
      },
    });
    const inv2 = await prisma.saleInvoice.create({
      data: {
        number: 102,
        customerId: cust.id,
        warehouseId: warehouse.id,
        status: InvoiceStatus.CONFIRMED,
        subtotal: 50_000,
        total: 50_000,
        paidAmount: 50_000,
        dueAmount: 0,
      },
    });

    // دو سند برای inv1 و صفر سند برای inv2 (تعداد برابر = ۲)
    for (let i = 1; i <= 2; i++) {
      const v = await prisma.voucher.create({
        data: {
          sourceType: VoucherSourceType.SALE_INVOICE,
          sourceId: inv1.id,
          idempotencyKey: `dup-inv1-${i}`,
        },
      });
      await prisma.voucherLine.createMany({
        data: [
          { voucherId: v.id, account: FixedAccount.CASH, amount: 50_000 },
          { voucherId: v.id, account: FixedAccount.SALES, amount: -50_000 },
        ],
      });
    }

    const r1 = await reconciliation.reconcile();
    expect(r1.ok).toBe(false);
    expect(r1.coverage.find((c) => c.sourceType === VoucherSourceType.SALE_INVOICE)?.ok).toBe(false);
    expect(r1.coverage).toHaveLength(20);

    // پاک‌سازی و تست cutover قرارداد پروژه
    await cleanAccountingTables();
    const cust2 = await prisma.customer.create({ data: { firstName: 'نیما', lastName: 'راد' } });
    const prod = await prisma.product.create({
      data: { name: 'کابینت تست', sku: 'SKU-CUT-1' },
    });
    const bom = await prisma.billOfMaterials.create({
      data: { code: 'BOM-CUT-1', name: 'فرمول تست', productId: prod.id },
    });

    // قرارداد قدیمی پیش از cutover بدون سند نباید خطا بدهد
    const orderOld = await prisma.productionOrder.create({
      data: {
        code: 'ORD-OLD-1',
        bomId: bom.id,
        productId: prod.id,
        customerId: cust2.id,
        targetQuantity: 1,
      },
    });
    await prisma.projectContract.create({
      data: {
        contractNumber: 'CONT-OLD-1',
        productionOrderId: orderOld.id,
        totalAmount: 100_000,
        discount: 0,
        tax: 0,
        ledgerVersion: 0,
        createdAt: new Date('2026-11-01T10:00:00Z'),
      },
    });
    const rOldOnly = await reconciliation.reconcile();
    expect(rOldOnly.ok).toBe(true);

    // قرارداد جدید پس از cutover بدون سند باید ok: false بدهد
    const orderNew = await prisma.productionOrder.create({
      data: {
        code: 'ORD-CUT-1',
        bomId: bom.id,
        productId: prod.id,
        customerId: cust2.id,
        targetQuantity: 1,
      },
    });
    await prisma.projectContract.create({
      data: {
        contractNumber: 'CONT-CUT-1',
        productionOrderId: orderNew.id,
        totalAmount: 200_000,
        discount: 0,
        tax: 0,
        ledgerVersion: 0,
        createdAt: new Date('2026-12-10T10:00:00Z'), // پس از cutover
      },
    });

    const r2 = await reconciliation.reconcile();
    expect(r2.ok).toBe(false);
    expect(r2.coverage.find((c) => c.sourceType === VoucherSourceType.PROJECT_CONTRACT)?.ok).toBe(false);
  });
});
