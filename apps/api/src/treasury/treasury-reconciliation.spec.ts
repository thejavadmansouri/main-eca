/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FixedAccount, VoucherSourceType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ChequesService } from '../sales/cheques.service';
import { PostingService } from '../vouchers/posting.service';
import { ReconciliationService } from '../vouchers/reconciliation.service';
import { TreasuryService } from './treasury.service';

/**
 * تست یکپارچه تطبیق خزانه و اسناد حسابداری (#52, #58, #59, #60).
 *
 * سرویس‌های واقعی TreasuryService، PostingService و ReconciliationService
 * روی یک شبیه‌ساز حافظه‌ای سازگار اجرا می‌شوند تا تایید شود:
 *  1) سپردن چک دستی پیش از وصول، مغایرت موجودی بانک نمی‌سازد (#58).
 *  2) وصول اتمیک چک فروش و چک دستی، موجودی خزانه و خطوط سند را هم‌تراز نگه می‌دارد (#52).
 *  3) هرگونه ناهماهنگی موجودی خزانه توسط ReconciliationService کشف می‌شود (ok=false).
 */
describe('TreasuryService + ReconciliationService integration (#52, #58)', () => {
  let treasury: TreasuryService;
  let reconciliation: ReconciliationService;
  let state: {
    accounts: Array<{ id: string; name: string; type: string; balance: number; isActive: boolean }>;
    cheques: Array<any>;
    vouchers: Array<{ id: string; number: number; sourceType: VoucherSourceType; sourceId: string; idempotencyKey: string }>;
    voucherLines: Array<{ voucherId: string; account: FixedAccount; amount: number; customerId: string | null; treasuryAccountId: string | null }>;
    transactions: Array<any>;
  };
  let prisma: any;

  beforeEach(async () => {
    let seq = 1;
    state = {
      accounts: [{ id: 'bank-1', name: 'بانک ملت', type: 'BANK', balance: 0, isActive: true }],
      cheques: [],
      vouchers: [],
      voucherLines: [],
      transactions: [],
    };

    prisma = {
      treasuryAccount: {
        findMany: jest.fn(async () => state.accounts.map((a) => ({ ...a }))),
        findUnique: jest.fn(async ({ where }: any) => {
          const found = state.accounts.find((a) => a.id === where.id);
          return found ? { ...found } : null;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const acc = state.accounts.find((a) => a.id === where.id)!;
          if (data.balance?.increment != null) acc.balance += data.balance.increment;
          if (data.balance?.decrement != null) acc.balance -= data.balance.decrement;
          return { ...acc };
        }),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      cheque: {
        findUnique: jest.fn(async ({ where }: any) => {
          const found = state.cheques.find((c) => c.id === where.id);
          return found ? { ...found } : null;
        }),
        findMany: jest.fn(async ({ where }: any) => {
          return state.cheques.filter((c) => {
            if (where?.status && c.status !== where.status) return false;
            if (where?.chequeType && c.chequeType !== where.chequeType) return false;
            return true;
          });
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const found = state.cheques.find((c) => c.id === where.id)!;
          Object.assign(found, data);
          return { ...found };
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const c of state.cheques) {
            if (where?.id && c.id !== where.id) continue;
            if (where?.status && c.status !== where.status) continue;
            Object.assign(c, data);
            count++;
          }
          return { count };
        }),
      },
      treasuryTransaction: {
        findMany: jest.fn(async () => []),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `tr-${seq++}`, ...data };
          state.transactions.push(row);
          return row;
        }),
      },
      voucher: {
        findUnique: jest.fn(async ({ where }: any) =>
          state.vouchers.find((v) => v.idempotencyKey === where.idempotencyKey) ?? null,
        ),
        findFirst: jest.fn(async () => null),
        findMany: jest.fn(async ({ where }: any = {}) => {
          if (where?.sourceType) {
            return state.vouchers.filter((v) => v.sourceType === where.sourceType);
          }
          return state.vouchers.map((v) => ({
            id: v.id,
            sourceType: v.sourceType,
            sourceId: v.sourceId,
            reversesVoucherId: null,
          }));
        }),
        create: jest.fn(async ({ data }: any) => {
          const v = {
            id: `v-${seq}`,
            number: seq++,
            sourceType: data.sourceType,
            sourceId: data.sourceId,
            idempotencyKey: data.idempotencyKey,
          };
          state.vouchers.push(v);
          return { id: v.id, number: v.number };
        }),
      },
      voucherLine: {
        createMany: jest.fn(async ({ data }: any) => {
          for (const l of data) state.voucherLines.push({ ...l });
          return { count: data.length };
        }),
        findMany: jest.fn(async () => state.voucherLines.map((l) => ({ ...l }))),
      },
      customerLedger: {
        findMany: jest.fn(async () => []),
        create: jest.fn(async () => ({})),
      },
      saleInvoice: { findMany: jest.fn(async () => []), update: jest.fn(async () => ({})) },
      saleCorrection: { findMany: jest.fn(async () => []) },
      saleReturn: { findMany: jest.fn(async () => []) },
      purchaseInvoice: { findMany: jest.fn(async () => []) },
      customerPayout: { findMany: jest.fn(async () => []) },
      receiptPayment: { findMany: jest.fn(async () => []) },
      receipt: { findMany: jest.fn(async () => []) },
      paymentReversal: { findMany: jest.fn(async () => []) },
      projectContract: { findMany: jest.fn(async () => []) },
      $queryRaw: jest.fn(async () => [{ nextval: BigInt(seq++) }]),
      $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TreasuryService,
        PostingService,
        ReconciliationService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ChequesService,
          useValue: { deposit: jest.fn(), cash: jest.fn(), bounce: jest.fn() },
        },
      ],
    }).compile();

    treasury = module.get(TreasuryService);
    reconciliation = module.get(ReconciliationService);
  });

  it('سپردن و سپس وصول چک دستی در تمام مراحل با گزارش تطبیق هم‌خوان می‌ماند (#58)', async () => {
    state.cheques.push({
      id: 'ch-manual-1',
      number: '5511',
      status: 'IN_HAND',
      chequeType: 'RECEIVABLE',
      amount: 10_000_000,
      customerId: 'cust-1',
      paymentId: null,
      receiptPaymentId: null,
      payment: null,
      receiptPayment: null,
      targetAccountId: null,
    });
    // سند اولیه ثبت چک دستی
    state.vouchers.push({
      id: 'v-init',
      number: 1,
      sourceType: VoucherSourceType.TREASURY_CHEQUE,
      sourceId: 'ch-manual-1',
      idempotencyKey: 'init-1',
    });
    state.voucherLines.push(
      { voucherId: 'v-init', account: FixedAccount.CHEQUES, amount: 10_000_000, customerId: null, treasuryAccountId: null },
      { voucherId: 'v-init', account: FixedAccount.CUSTOMERS, amount: -10_000_000, customerId: 'cust-1', treasuryAccountId: null },
    );
    prisma.customerLedger.findMany.mockResolvedValue([
      { customerId: 'cust-1', amount: -10_000_000, type: 'RECEIPT' },
    ]);

    await treasury.depositCheque('ch-manual-1', { targetAccountId: 'bank-1' });
    const midReport = await reconciliation.reconcile();
    expect(midReport.ok).toBe(true);
    expect(midReport.treasuryAccounts[0]).toMatchObject({
      id: 'bank-1',
      fromVouchers: 0,
      fromOperations: 0,
      difference: 0,
    });

    await treasury.clearCheque('ch-manual-1', { targetAccountId: 'bank-1' });
    const finalReport = await reconciliation.reconcile();
    expect(finalReport.ok).toBe(true);
    expect(finalReport.treasuryAccounts[0]).toMatchObject({
      id: 'bank-1',
      fromVouchers: 10_000_000,
      fromOperations: 10_000_000,
      difference: 0,
    });
  });

  it('وصول اتمیک چکِ فروش و کشف مغایرت در صورت دست‌کاری موجودی خزانه (#52)', async () => {
    state.cheques.push({
      id: 'ch-sale-1',
      number: '7722',
      status: 'DEPOSITED',
      chequeType: 'RECEIVABLE',
      amount: 18_000_000,
      customerId: 'cust-2',
      paymentId: 'pay-1',
      receiptPaymentId: null,
      payment: { amount: 18_000_000, invoice: null },
      receiptPayment: null,
      targetAccountId: 'bank-1',
    });
    // فاکتور فروش + سند فروش + سند سپردن قبلی چک فروش:
    // فاکتور: CHEQUES +18m / SALES -18m؛ سپردن: BANK +18m / CHEQUES -18m
    prisma.saleInvoice.findMany.mockResolvedValue([
      { id: 'inv-1', status: 'CONFIRMED', subtotal: 18_000_000, discount: 0, financeCharge: 0, lines: [] },
    ]);
    state.vouchers.push(
      {
        id: 'v-sale',
        number: 1,
        sourceType: VoucherSourceType.SALE_INVOICE,
        sourceId: 'inv-1',
        idempotencyKey: 'sale-inv-1',
      },
      {
        id: 'v-dep',
        number: 2,
        sourceType: VoucherSourceType.CHEQUE_DEPOSIT,
        sourceId: 'ch-sale-1',
        idempotencyKey: 'dep-ch-sale-1',
      },
    );
    state.voucherLines.push(
      { voucherId: 'v-sale', account: FixedAccount.CHEQUES, amount: 18_000_000, customerId: null, treasuryAccountId: null },
      { voucherId: 'v-sale', account: FixedAccount.SALES, amount: -18_000_000, customerId: null, treasuryAccountId: null },
      { voucherId: 'v-dep', account: FixedAccount.BANK, amount: 18_000_000, customerId: null, treasuryAccountId: null },
      { voucherId: 'v-dep', account: FixedAccount.CHEQUES, amount: -18_000_000, customerId: null, treasuryAccountId: null },
    );

    const cleared = await treasury.clearCheque('ch-sale-1', { targetAccountId: 'bank-1' });
    expect(cleared.status).toBe('CASHED');

    const okReport = await reconciliation.reconcile();
    expect(okReport.ok).toBe(true);
    expect(okReport.treasuryAccounts[0]).toMatchObject({
      id: 'bank-1',
      fromVouchers: 18_000_000,
      fromOperations: 18_000_000,
      difference: 0,
    });

    // شبیه‌سازی دست‌کاری خارج از سند روی موجودی خزانه
    state.accounts[0].balance = 17_000_000;
    const mismatchReport = await reconciliation.reconcile();
    expect(mismatchReport.ok).toBe(false);
    expect(mismatchReport.treasuryAccounts[0].difference).toBe(1_000_000);
  });

  it('وصول هم‌زمان دوگانه چک: دومی با updateMany count=0 به ConflictException می‌خورد و موجودی بانک دوبار افزایش نمی‌یابد (C-2)', async () => {
    state.cheques.push({
      id: 'ch-race-1',
      number: '9901',
      status: 'IN_HAND',
      chequeType: 'RECEIVABLE',
      amount: 15_000_000,
      customerId: 'cust-3',
      paymentId: null,
      receiptPaymentId: null,
      payment: null,
      receiptPayment: null,
      targetAccountId: null,
    });
    // سند اولیه ثبت چک دستی
    state.vouchers.push({
      id: 'v-init-race',
      number: 1,
      sourceType: VoucherSourceType.TREASURY_CHEQUE,
      sourceId: 'ch-race-1',
      idempotencyKey: 'init-race-1',
    });
    state.voucherLines.push(
      { voucherId: 'v-init-race', account: FixedAccount.CHEQUES, amount: 15_000_000, customerId: null, treasuryAccountId: null },
      { voucherId: 'v-init-race', account: FixedAccount.CUSTOMERS, amount: -15_000_000, customerId: 'cust-3', treasuryAccountId: null },
    );
    prisma.customerLedger.findMany.mockResolvedValue([
      { customerId: 'cust-3', amount: -15_000_000, type: 'RECEIPT' },
    ]);

    const results = await Promise.allSettled([
      treasury.clearCheque('ch-race-1', { targetAccountId: 'bank-1' }),
      treasury.clearCheque('ch-race-1', { targetAccountId: 'bank-1' }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);

    // موجودی بانک، تراکنش خزانه و سند دقیقاً یک‌بار ثبت شده‌اند
    expect(state.accounts[0].balance).toBe(15_000_000);
    expect(state.transactions).toHaveLength(1);
    expect(state.vouchers).toHaveLength(2);

    // قفل ردیف (FOR UPDATE) و گذار شرطی updateMany فراخوانی شده‌اند
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.cheque.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.cheque.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { id: 'ch-race-1', status: 'IN_HAND' },
        data: expect.objectContaining({ status: 'CASHED' }),
      }),
    );
    expect(prisma.cheque.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: 'ch-race-1', status: 'IN_HAND' },
        data: expect.objectContaining({ status: 'CASHED' }),
      }),
    );

    const report = await reconciliation.reconcile();
    expect(report.ok).toBe(true);
    expect(report.treasuryAccounts[0]).toMatchObject({
      id: 'bank-1',
      fromVouchers: 15_000_000,
      fromOperations: 15_000_000,
      difference: 0,
    });
  });
});
