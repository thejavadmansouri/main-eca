import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { FixedAccount, Role, VoucherSourceType } from '@prisma/client';

import { ROLES_KEY } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { CreateManualVoucherDto } from './dto/create-manual-voucher.dto';
import { PostingService } from './posting.service';
import { ReconciliationService } from './reconciliation.service';
import { TrialBalanceService } from './trial-balance.service';
import { VouchersController } from './vouchers.controller';

const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
});

describe('Manual Accounting Vouchers (POST /vouchers)', () => {
  let controller: VouchersController;
  let prisma: any;
  let posting: { post: jest.Mock };

  beforeEach(async () => {
    posting = {
      post: jest.fn().mockResolvedValue({ id: 'v-manual-1', number: 42 }),
    };
    prisma = {
      voucher: {
        findUnique: jest.fn().mockResolvedValue(null),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'v-manual-1',
          number: 42,
          sourceType: VoucherSourceType.MANUAL,
          sourceId: 'src-1',
          note: 'ثبت هزینه کارگاه',
          userId: 'u-1',
          createdAt: new Date('2026-04-01T10:00:00Z'),
          reversesVoucherId: null,
          lines: [
            {
              account: FixedAccount.OPERATING_EXPENSE,
              amount: 500000,
              customerId: null,
              note: 'هزینه آب و برق',
            },
            {
              account: FixedAccount.CASH,
              amount: -500000,
              customerId: null,
              note: 'پرداخت نقدی',
            },
          ],
        }),
      },
      customer: { findMany: jest.fn().mockResolvedValue([]) },
      treasuryAccount: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      treasuryTransaction: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 'tt-1' }),
      },
      saleReturn: { findMany: jest.fn().mockResolvedValue([]) },
      saleCorrection: { findMany: jest.fn().mockResolvedValue([]) },
      paymentReversal: { findMany: jest.fn().mockResolvedValue([]) },
      purchaseInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([{ nextval: BigInt(1) }]),
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          ...prisma,
          voucher: {
            ...prisma.voucher,
            findUniqueOrThrow: prisma.voucher.findUniqueOrThrow,
          },
        }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [VouchersController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: PostingService, useValue: posting },
        { provide: ReconciliationService, useValue: {} },
        { provide: TrialBalanceService, useValue: {} },
      ],
    }).compile();

    controller = module.get(VouchersController);
  });

  it('CreateManualVoucherDto کمتر از ۲ خط یا حساب نامعتبر را رد می‌کند', async () => {
    await expect(
      pipe.transform(
        {
          lines: [{ account: 'CASH', debit: 1000, credit: 0 }],
        },
        { metatype: CreateManualVoucherDto, type: 'body' },
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      pipe.transform(
        {
          lines: [
            { account: 'NOT_A_REAL_ACCOUNT', debit: 1000, credit: 0 },
            { account: 'CASH', debit: 0, credit: 1000 },
          ],
        },
        { metatype: CreateManualVoucherDto, type: 'body' },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('سند دستی متوازن با منبع MANUAL و کلید یکتا ثبت می‌شود', async () => {
    const out = await controller.createManual(
      {
        note: 'ثبت هزینه کارگاه',
        lines: [
          {
            account: FixedAccount.OPERATING_EXPENSE,
            debit: 500000,
            credit: 0,
            note: 'هزینه آب و برق',
          },
          {
            account: FixedAccount.CASH,
            debit: 0,
            credit: 500000,
            note: 'پرداخت نقدی',
          },
        ],
      },
      { user: { userId: 'u-1' } },
    );

    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: VoucherSourceType.MANUAL,
        sourceId: expect.any(String),
        idempotencyKey: expect.stringMatching(/^manual:/),
        lines: [
          expect.objectContaining({
            account: FixedAccount.OPERATING_EXPENSE,
            amount: 500000,
          }),
          expect.objectContaining({
            account: FixedAccount.CASH,
            amount: -500000,
          }),
        ],
      }),
    );
    expect(out.sourceType).toBe(VoucherSourceType.MANUAL);
    expect(out.lines[0].debit).toBe(500000);
    expect(out.lines[1].credit).toBe(500000);
  });

  it('سند نامتوازن یا خط دارای بدهکار و بستانکار هم‌زمان رد می‌شود', async () => {
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 500000, credit: 0 },
          { account: FixedAccount.CASH, debit: 0, credit: 400000 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 100, credit: 100 },
          { account: FixedAccount.CASH, debit: 0, credit: 100 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(posting.post).not.toHaveBeenCalled();
  });

  it('خط با مبلغ صفر (debit=0 و credit=0) و سند تک‌خطی در کنترلر رد می‌شوند', async () => {
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 0, credit: 0 },
          { account: FixedAccount.CASH, debit: 0, credit: 0 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      controller.createManual({
        lines: [{ account: FixedAccount.CASH, debit: 5000, credit: 0 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(posting.post).not.toHaveBeenCalled();
  });

  it('idempotencyKey تکراری سند موجود را برمی‌گرداند و دوباره پست نمی‌کند', async () => {
    prisma.voucher.findUnique.mockResolvedValueOnce({
      id: 'v-existing',
      number: 99,
      sourceType: VoucherSourceType.MANUAL,
      sourceId: 'src-old',
      note: 'تکراری',
      userId: 'u-1',
      createdAt: new Date('2026-04-01T10:00:00Z'),
      reversesVoucherId: null,
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, amount: 1000, customerId: null, note: null },
        { account: FixedAccount.CASH, amount: -1000, customerId: null, note: null },
      ],
    });

    const out = await controller.createManual({
      idempotencyKey: 'dup-key-1',
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, debit: 1000, credit: 0 },
        { account: FixedAccount.CASH, debit: 0, credit: 1000 },
      ],
    });

    expect(out.id).toBe('v-existing');
    expect(out.number).toBe(99);
    expect(posting.post).not.toHaveBeenCalled();
  });

  it('VouchersController فقط برای نقش‌های ADMIN و MANAGER مجاز است و همه ۱۸ حساب ثابت پوشش دارند', () => {
    const reflector = new Reflector();
    const roles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      VouchersController.prototype.createManual,
      VouchersController,
    ]);
    expect(roles).toEqual([Role.ADMIN, Role.MANAGER]);
    expect(Object.keys(FixedAccount)).toHaveLength(18);
  });

  it('سند دستی با treasuryAccountId روی CASH/BANK موجودی و تراکنش خزانه را هم‌گام می‌کند', async () => {
    prisma.treasuryAccount.findMany.mockResolvedValueOnce([
      { id: 'bank-1', name: 'بانک ملت', type: 'BANK', isActive: true },
      { id: 'cash-1', name: 'صندوق اصلی', type: 'CASH', isActive: true },
    ]);

    await controller.createManual({
      note: 'واریز دستی به بانک از صندوق',
      lines: [
        {
          account: FixedAccount.BANK,
          debit: 2_500_000,
          credit: 0,
          treasuryAccountId: 'bank-1',
          note: 'واریز به حساب بانکی',
        },
        {
          account: FixedAccount.CASH,
          debit: 0,
          credit: 2_500_000,
          treasuryAccountId: 'cash-1',
          note: 'برداشت از صندوق',
        },
      ],
    });

    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith({
      where: { id: 'bank-1' },
      data: { balance: { increment: 2_500_000 } },
    });
    expect(prisma.treasuryAccount.updateMany).toHaveBeenCalledWith({
      where: { id: 'cash-1', balance: { gte: 2_500_000 } },
      data: { balance: { decrement: 2_500_000 } },
    });
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledTimes(2);
    expect(prisma.treasuryTransaction.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'DEPOSIT',
          targetAccountId: 'bank-1',
          amount: 2_500_000,
        }),
      }),
    );
    expect(prisma.treasuryTransaction.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'WITHDRAWAL',
          sourceAccountId: 'cash-1',
          amount: 2_500_000,
        }),
      }),
    );
  });

  it('تخصیص treasuryAccountId روی حساب غیر نقد/بانک یا کمبود موجودی رد می‌شود', async () => {
    await expect(
      controller.createManual({
        lines: [
          {
            account: FixedAccount.OPERATING_EXPENSE,
            debit: 1000,
            credit: 0,
            treasuryAccountId: 'cash-1',
          },
          { account: FixedAccount.CASH, debit: 0, credit: 1000 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.treasuryAccount.findMany.mockResolvedValueOnce([
      { id: 'cash-1', name: 'صندوق اصلی', type: 'CASH', isActive: true },
    ]);
    prisma.treasuryAccount.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 1000, credit: 0 },
          {
            account: FixedAccount.CASH,
            debit: 0,
            credit: 1000,
            treasuryAccountId: 'cash-1',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('01.01-F02: ثبت سند دستی روی حساب‌های کنترلی عملیاتی (مثل CUSTOMERS و SALES) رد می‌شود', async () => {
    for (const controlAcc of [
      FixedAccount.CUSTOMERS,
      FixedAccount.SUPPLIERS,
      FixedAccount.CHEQUES,
      FixedAccount.CHEQUES_PAYABLE,
      FixedAccount.SALES,
      FixedAccount.SALES_RETURN,
      FixedAccount.DISCOUNT,
      FixedAccount.FINANCE_CHARGE,
    ]) {
      await expect(
        controller.createManual({
          lines: [
            { account: controlAcc, debit: 5000, credit: 0 },
            { account: FixedAccount.CASH, debit: 0, credit: 5000 },
          ],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(posting.post).not.toHaveBeenCalled();
  });

  it('01.01-F02: ناهماهنگی نوع حساب خزانه با CASH در برابر BANK رد می‌شود و voucherId روی TreasuryTransaction ثبت می‌شود', async () => {
    prisma.treasuryAccount.findMany.mockResolvedValueOnce([
      { id: 'bank-1', name: 'بانک ملت', type: 'BANK', isActive: true },
    ]);
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 1000, credit: 0 },
          {
            account: FixedAccount.CASH,
            debit: 0,
            credit: 1000,
            treasuryAccountId: 'bank-1',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.treasuryAccount.findMany.mockResolvedValueOnce([
      { id: 'cash-1', name: 'صندوق اصلی', type: 'CASH_DESK', isActive: true },
    ]);
    await expect(
      controller.createManual({
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 1000, credit: 0 },
          {
            account: FixedAccount.BANK,
            debit: 0,
            credit: 1000,
            treasuryAccountId: 'cash-1',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.treasuryAccount.findMany.mockResolvedValueOnce([
      { id: 'bank-1', name: 'بانک ملت', type: 'BANK', isActive: true },
    ]);
    await controller.createManual({
      lines: [
        {
          account: FixedAccount.BANK,
          debit: 2000,
          credit: 0,
          treasuryAccountId: 'bank-1',
        },
        { account: FixedAccount.OPENING_BALANCE, debit: 0, credit: 2000 },
      ],
    });
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          voucherId: 'v-manual-1',
        }),
      }),
    );
  });

  it('01.01-F05: ارسال مجدد همان idempotencyKey با محتوای متفاوت به خطای تعارض ۴۰۹ می‌خورد', async () => {
    prisma.voucher.findUnique.mockResolvedValueOnce({
      id: 'v-existing',
      number: 99,
      sourceType: VoucherSourceType.MANUAL,
      sourceId: 'src-old',
      idempotencyKey: 'dup-key-conflict',
      note: 'سند قبلی',
      userId: 'u-1',
      createdAt: new Date('2026-04-01T10:00:00Z'),
      reversesVoucherId: null,
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, amount: 1000, customerId: null, treasuryAccountId: null, note: null },
        { account: FixedAccount.CASH, amount: -1000, customerId: null, treasuryAccountId: null, note: null },
      ],
    });

    await expect(
      controller.createManual({
        idempotencyKey: 'dup-key-conflict',
        lines: [
          { account: FixedAccount.OPERATING_EXPENSE, debit: 9999, credit: 0 },
          { account: FixedAccount.CASH, debit: 0, credit: 9999 },
        ],
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('01.01-F10: معکوس‌سازی سند دستی با reversesVoucherId، برگشت خزانه و جلوگیری از ابطال مجدد یا اسناد غیر دستی', async () => {
    const manualVoucher = {
      id: 'v-m-orig',
      number: 55,
      sourceType: VoucherSourceType.MANUAL,
      sourceId: 'src-m-1',
      idempotencyKey: 'manual:src-m-1',
      note: 'پرداخت هزینه از بانک',
      userId: 'u-1',
      createdAt: new Date('2026-04-01T10:00:00Z'),
      reversesVoucherId: null,
      reversedBy: [],
      lines: [
        {
          account: FixedAccount.OPERATING_EXPENSE,
          amount: 300_000,
          customerId: null,
          treasuryAccountId: null,
          note: 'هزینه',
        },
        {
          account: FixedAccount.BANK,
          amount: -300_000,
          customerId: null,
          treasuryAccountId: 'bank-1',
          note: 'برداشت بانک',
        },
      ],
    };

    prisma.voucher.findUnique
      .mockResolvedValueOnce(manualVoucher) // load original
      .mockResolvedValueOnce(null); // check existingReversal
    prisma.treasuryAccount.findMany.mockResolvedValueOnce([
      { id: 'bank-1', name: 'بانک ملت', type: 'BANK', isActive: true },
    ]);
    posting.post.mockResolvedValueOnce({ id: 'v-m-rev', number: 56 });
    prisma.voucher.findUniqueOrThrow.mockResolvedValueOnce({
      id: 'v-m-rev',
      number: 56,
      sourceType: VoucherSourceType.MANUAL,
      sourceId: 'v-m-orig',
      note: 'معکوس سند ۵۵',
      userId: 'u-1',
      createdAt: new Date('2026-04-02T10:00:00Z'),
      reversesVoucherId: 'v-m-orig',
      lines: [
        { account: FixedAccount.OPERATING_EXPENSE, amount: -300_000, customerId: null, treasuryAccountId: null, note: 'معکوس: هزینه' },
        { account: FixedAccount.BANK, amount: 300_000, customerId: null, treasuryAccountId: 'bank-1', note: 'معکوس: برداشت بانک' },
      ],
    });

    const reversed = await (controller as any).reverseManual(
      'v-m-orig',
      { note: 'اشتباه ثبت شده' },
      { user: { userId: 'u-1' } },
    );

    expect(reversed.reversesVoucherId).toBe('v-m-orig');
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: VoucherSourceType.MANUAL,
        reversesVoucherId: 'v-m-orig',
        lines: [
          expect.objectContaining({ account: FixedAccount.OPERATING_EXPENSE, amount: -300_000 }),
          expect.objectContaining({ account: FixedAccount.BANK, amount: 300_000, treasuryAccountId: 'bank-1' }),
        ],
      }),
    );
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith({
      where: { id: 'bank-1' },
      data: { balance: { increment: 300_000 } },
    });
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'DEPOSIT',
          targetAccountId: 'bank-1',
          amount: 300_000,
          voucherId: 'v-m-rev',
        }),
      }),
    );

    // ابطال مجدد رد می‌شود
    prisma.voucher.findUnique.mockResolvedValueOnce({
      ...manualVoucher,
      reversedBy: [{ id: 'v-m-rev', number: 56, idempotencyKey: 'manual-reverse:v-m-orig:1' }],
    });
    await expect(
      (controller as any).reverseManual('v-m-orig', {}, { user: { userId: 'u-1' } }),
    ).rejects.toMatchObject({ status: 409 });

    for (const idempotencyKey of ['HR-salary-slip', 'HR-advance-request']) {
      prisma.voucher.findUnique.mockResolvedValueOnce({ ...manualVoucher, idempotencyKey });
      await expect(controller.reverseManual('v-m-orig', {})).rejects.toThrow('پرسنلی');
    }
    // سند غیردستی رد می‌شود
    prisma.voucher.findUnique.mockResolvedValueOnce({
      ...manualVoucher,
      sourceType: VoucherSourceType.SALE_INVOICE,
    });
    await expect(
      (controller as any).reverseManual('v-m-orig', {}, { user: { userId: 'u-1' } }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('01.01-F07 & F08: خطای ۴۰۰ روی sourceType/from/to نامعتبر و ۴۰۴ در نبود سند findOne', async () => {
    await expect(
      controller.list('INVALID_TYPE', undefined, undefined, undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.list(undefined, undefined, 'bad-date', undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.list(undefined, undefined, '2026-03-20', '2026-03-19'),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.voucher.findUnique.mockResolvedValueOnce(null);
    await expect(controller.findOne('missing-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
