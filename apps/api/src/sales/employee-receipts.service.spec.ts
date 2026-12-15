import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  FixedAccount,
  PaymentMethod,
  VoucherSourceType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PostingService } from '../vouchers/posting.service';
import { CreateReceiptDto } from './dto/create-receipt.dto';
import { LedgerService } from './ledger.service';
import { ReceiptsService } from './receipts.service';

const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
});

describe('Employee Receipts & Null-Safe Customer Rendering', () => {
  let service: ReceiptsService;
  let prisma: any;
  let ledger: { balance: jest.Mock; record: jest.Mock };
  let posting: { post: jest.Mock };
  let realtime: { broadcast: jest.Mock };

  beforeEach(async () => {
    ledger = { balance: jest.fn(), record: jest.fn() };
    posting = { post: jest.fn().mockResolvedValue({ id: 'v1', number: 1 }) };
    realtime = { broadcast: jest.fn() };

    const treasuryAcc = {
      id: 'acc-cash',
      name: 'صندوق اصلی',
      type: 'CASH_DESK',
      isActive: true,
    };

    prisma = {
      customer: { findUnique: jest.fn() },
      employee: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'emp-1',
          firstName: 'رضا',
          lastName: 'کریمی',
          personnelCode: 'EMP-101',
        }),
      },
      receipt: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 'rec-emp-1', number: 55 }),
      },
      receiptPayment: { create: jest.fn().mockResolvedValue({ id: 'rp-1' }) },
      cheque: {
        create: jest.fn().mockResolvedValue({ id: 'ch-emp-1', number: '998877' }),
      },
      saleInvoice: { findMany: jest.fn(), updateMany: jest.fn() },
      treasuryAccount: {
        findUnique: jest.fn().mockResolvedValue(treasuryAcc),
        update: jest.fn().mockResolvedValue(treasuryAcc),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      treasuryTransaction: { create: jest.fn().mockResolvedValue({ id: 'tr-1' }) },
      $queryRaw: jest.fn().mockResolvedValue([{ nextval: 10n }]),
      $transaction: jest.fn(async (arg: unknown) => {
        if (typeof arg === 'function') return arg(prisma);
        return Promise.all(arg as Promise<unknown>[]);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReceiptsService,
        { provide: PrismaService, useValue: prisma },
        { provide: LedgerService, useValue: ledger },
        { provide: EventsGateway, useValue: realtime },
        { provide: PostingService, useValue: posting },
      ],
    }).compile();

    service = module.get(ReceiptsService);
  });

  it('CreateReceiptDto از نوع EMPLOYEE را با employeeId و بدون customerId می‌پذیرد', async () => {
    const out = (await pipe.transform(
      {
        receiptKind: 'EMPLOYEE',
        employeeId: 'emp-1',
        direction: 'OUT',
        reason: 'مساعده حقوق',
        payments: [{ method: 'CASH', amount: 2000000 }],
      },
      { metatype: CreateReceiptDto, type: 'body' },
    )) as CreateReceiptDto;

    expect(out.receiptKind).toBe('EMPLOYEE');
    expect(out.customerId).toBeUndefined();
    expect(out.reason).toBe('مساعده حقوق');
  });

  it('پرداخت پرسنلی (OUT) بدون علت پرداخت رد می‌شود', async () => {
    await expect(
      service.create({
        receiptKind: 'EMPLOYEE',
        employeeId: 'emp-1',
        direction: 'OUT',
        payments: [{ method: PaymentMethod.CASH, amount: 1_000_000 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('پرداخت پرسنلی (OUT) دفتر مشتری را دست نمی‌زند، خزانه را کم می‌کند و سند EMPLOYEE_RECEIPT می‌زند', async () => {
    prisma.receipt.findUnique
      .mockResolvedValueOnce(null) // idempotency check
      .mockResolvedValueOnce({
        id: 'rec-emp-1',
        number: 55,
        customerId: null,
        employeeId: 'emp-1',
        receiptKind: 'EMPLOYEE',
        direction: 'OUT',
        reason: 'مساعده حقوق',
        amount: 2_000_000,
        method: PaymentMethod.CASH,
        customer: null,
        employee: {
          id: 'emp-1',
          firstName: 'رضا',
          lastName: 'کریمی',
          personnelCode: 'EMP-101',
          jobTitle: 'نجار',
        },
        user: { id: 'u-1', fullName: 'مدیر' },
        payments: [],
        allocations: [],
      });

    const res = await service.create(
      {
        idempotencyKey: 'idem-emp-out',
        receiptKind: 'EMPLOYEE',
        employeeId: 'emp-1',
        direction: 'OUT',
        reason: 'مساعده حقوق',
        payments: [
          {
            method: PaymentMethod.CASH,
            amount: 2_000_000,
            treasuryAccountId: 'acc-cash',
          },
        ],
      },
      'u-1',
    );

    expect(ledger.record).not.toHaveBeenCalled();
    expect(ledger.balance).not.toHaveBeenCalled();
    expect(prisma.saleInvoice.findMany).not.toHaveBeenCalled();
    expect(prisma.treasuryAccount.updateMany).toHaveBeenCalledWith({
      where: { id: 'acc-cash', balance: { gte: 2_000_000 } },
      data: { balance: { decrement: 2_000_000 } },
    });
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: VoucherSourceType.EMPLOYEE_RECEIPT,
        lines: [
          expect.objectContaining({
            account: FixedAccount.STAFF_ADVANCE,
            amount: 2_000_000,
          }),
          expect.objectContaining({
            account: FixedAccount.CASH,
            amount: -2_000_000,
            treasuryAccountId: 'acc-cash',
          }),
        ],
      }),
    );
    expect(res.customerName).toBe('رضا کریمی');
  });

  it('پرداخت با دلیل هزینه، حساب OPERATING_EXPENSE را بدهکار می‌کند و موجودی ناکافی خزانه را رد می‌کند', async () => {
    prisma.treasuryAccount.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.create({
        receiptKind: 'EMPLOYEE',
        employeeId: 'emp-1',
        direction: 'OUT',
        reason: 'هزینه خرید چسب کارگاه',
        payments: [
          {
            method: PaymentMethod.CASH,
            amount: 500_000,
            treasuryAccountId: 'acc-cash',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.treasuryAccount.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.receipt.findUnique.mockResolvedValueOnce({
      id: 'rec-emp-1',
      number: 56,
      customerId: null,
      employeeId: 'emp-1',
      receiptKind: 'EMPLOYEE',
      direction: 'OUT',
      reason: 'هزینه خرید چسب کارگاه',
      amount: 500_000,
      method: PaymentMethod.CASH,
      customer: null,
      employee: {
        id: 'emp-1',
        firstName: 'رضا',
        lastName: 'کریمی',
        personnelCode: 'EMP-101',
        jobTitle: 'نجار',
      },
      payments: [],
      allocations: [],
    });

    await service.create({
      receiptKind: 'EMPLOYEE',
      employeeId: 'emp-1',
      direction: 'OUT',
      reason: 'هزینه خرید چسب کارگاه',
      payments: [
        {
          method: PaymentMethod.CASH,
          amount: 500_000,
          treasuryAccountId: 'acc-cash',
        },
      ],
    });

    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: VoucherSourceType.EMPLOYEE_RECEIPT,
        lines: expect.arrayContaining([
          expect.objectContaining({
            account: FixedAccount.OPERATING_EXPENSE,
            amount: 500_000,
          }),
        ]),
      }),
    );
  });

  it('findAll با customerId و customer تهی بدون خطا کار می‌کند', async () => {
    prisma.receipt.findMany.mockResolvedValueOnce([
      {
        id: 'r-null',
        number: 99,
        customerId: null,
        employeeId: null,
        receiptKind: 'EMPLOYEE',
        direction: 'IN',
        amount: 100000,
        method: PaymentMethod.CASH,
        customer: null,
        employee: null,
        user: null,
        payments: [],
      },
    ]);
    prisma.receipt.count.mockResolvedValueOnce(1);

    const list = await service.findAll({ receiptKind: 'EMPLOYEE' });
    expect(list.data[0].customerName).toBe('—');
  });

  it('EMPLOYEE بدون employeeId و CUSTOMER بدون customerId رد می‌شوند', async () => {
    await expect(
      service.create({
        receiptKind: 'EMPLOYEE',
        direction: 'IN',
        payments: [{ method: PaymentMethod.CASH, amount: 100_000 }],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ error: 'EMPLOYEE_REQUIRED' }),
    });

    await expect(
      service.create({
        receiptKind: 'CUSTOMER',
        direction: 'IN',
        payments: [{ method: PaymentMethod.CASH, amount: 100_000 }],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ error: 'CUSTOMER_REQUIRED' }),
    });
  });

  it('دریافت پرسنلی (IN) خزانه را افزایش می‌دهد، سند EMPLOYEE_RECEIPT متوازن می‌زند و findOne بدون customer ایمن است', async () => {
    prisma.receipt.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'rec-emp-in-1',
        number: 57,
        customerId: null,
        employeeId: 'emp-1',
        receiptKind: 'EMPLOYEE',
        direction: 'IN',
        reason: 'بازگشت مانده تنخواه',
        amount: 750_000,
        method: PaymentMethod.CASH,
        customer: null,
        employee: {
          id: 'emp-1',
          firstName: 'رضا',
          lastName: 'کریمی',
          personnelCode: 'EMP-101',
          jobTitle: 'نجار',
        },
        user: { id: 'u-1', fullName: 'مدیر' },
        payments: [],
        allocations: [],
      });

    const res = await service.create(
      {
        idempotencyKey: 'idem-emp-in',
        receiptKind: 'EMPLOYEE',
        employeeId: 'emp-1',
        direction: 'IN',
        reason: 'بازگشت مانده تنخواه',
        payments: [
          {
            method: PaymentMethod.CASH,
            amount: 750_000,
            treasuryAccountId: 'acc-cash',
          },
        ],
      },
      'u-1',
    );

    expect(ledger.record).not.toHaveBeenCalled();
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith({
      where: { id: 'acc-cash' },
      data: { balance: { increment: 750_000 } },
    });
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: VoucherSourceType.EMPLOYEE_RECEIPT,
        lines: [
          expect.objectContaining({
            account: FixedAccount.CASH,
            amount: 750_000,
            treasuryAccountId: 'acc-cash',
          }),
          expect.objectContaining({
            account: FixedAccount.STAFF_ADVANCE,
            amount: -750_000,
          }),
        ],
      }),
    );
    expect(res.customerId).toBeNull();
    expect(res.customerName).toBe('رضا کریمی');

    // findOne when both customer and employee are null
    prisma.receipt.findUnique.mockResolvedValueOnce({
      id: 'rec-null-both',
      number: 58,
      customerId: null,
      employeeId: null,
      receiptKind: 'EMPLOYEE',
      direction: 'IN',
      amount: 100_000,
      method: PaymentMethod.CASH,
      customer: null,
      employee: null,
      user: null,
      payments: [],
      allocations: [],
    });
    const oneNull = await service.findOne('rec-null-both');
    expect(oneNull.customerName).toBe('—');
  });

  it('دریافت چکی پرسنلی (IN + CHEQUE) مبلغ چک را ثبت و سند STAFF_ADVANCE/CHEQUES می‌زند', async () => {
    prisma.receipt.findUnique.mockResolvedValueOnce({
      id: 'rec-emp-cheque-1',
      number: 59,
      customerId: null,
      employeeId: 'emp-1',
      receiptKind: 'EMPLOYEE',
      direction: 'IN',
      reason: 'تسویه مساعده با چک',
      amount: 4_000_000,
      method: PaymentMethod.CHEQUE,
      customer: null,
      employee: {
        id: 'emp-1',
        firstName: 'رضا',
        lastName: 'کریمی',
        personnelCode: 'EMP-101',
        jobTitle: 'نجار',
      },
      user: { id: 'u-1', fullName: 'مدیر' },
      payments: [],
      allocations: [],
    });

    await service.create(
      {
        receiptKind: 'EMPLOYEE',
        employeeId: 'emp-1',
        direction: 'IN',
        reason: 'تسویه مساعده با چک',
        payments: [
          {
            method: PaymentMethod.CHEQUE,
            amount: 4_000_000,
            cheque: {
              number: '998877',
              bankName: 'ملی',
              dueDate: '2026-09-01',
            },
          },
        ],
      },
      'u-1',
    );

    expect(prisma.cheque.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: 4_000_000,
        number: '998877',
        bankName: 'ملی',
      }),
    });
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: VoucherSourceType.EMPLOYEE_RECEIPT,
        lines: [
          expect.objectContaining({
            account: FixedAccount.CHEQUES,
            amount: 4_000_000,
          }),
          expect.objectContaining({
            account: FixedAccount.STAFF_ADVANCE,
            amount: -4_000_000,
          }),
        ],
      }),
    );
  });
});
