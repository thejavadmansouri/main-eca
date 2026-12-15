/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ChequesService } from '../sales/cheques.service';
import { PostingService } from '../vouchers/posting.service';
import { TreasuryService } from './treasury.service';

describe('TreasuryService', () => {
  let service: TreasuryService;
  let prisma: any;
  let cheques: { deposit: jest.Mock; cash: jest.Mock; bounce: jest.Mock };
  let posting: { post: jest.Mock };

  const account = (id: string, balance = 50000000, type = 'BANK') => ({
    id,
    name: id,
    balance,
    type,
    isActive: true,
  });

  const cheque = (overrides: Record<string, unknown> = {}) => ({
    id: 'ch-1',
    number: '123456',
    status: 'IN_HAND',
    chequeType: 'RECEIVABLE',
    amount: 25000000,
    customerId: 'cust-1',
    supplierId: null,
    dueDate: new Date(),
    ...overrides,
  });

  beforeEach(async () => {
    prisma = {
      treasuryAccount: {
        findMany: jest.fn().mockResolvedValue([account('acc-1')]),
        findUnique: jest.fn().mockResolvedValue(account('acc-1')),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'acc-new', ...data }),
          ),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'acc-1', ...data }),
          ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      cheque: {
        findMany: jest.fn().mockResolvedValue([cheque()]),
        findUnique: jest.fn().mockResolvedValue(cheque()),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'ch-new', ...data }),
          ),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'ch-1', ...data }),
          ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue({ id: 'cust-1' }),
      },
      supplier: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'sup-1', name: 'تأمین‌کننده' }),
      },
      customerLedger: {
        create: jest.fn().mockResolvedValue({ id: 'ledger-1' }),
      },
      saleInvoice: {
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
      },
      voucher: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      treasuryTransaction: {
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'tr-new', ...data }),
          ),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'tr-new', ...data }),
          ),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ nextval: 1n }]),
      $transaction: jest
        .fn()
        .mockImplementation((callback) => callback(prisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TreasuryService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ChequesService,
          useValue: {
            deposit: jest.fn().mockResolvedValue(undefined),
            cash: jest.fn().mockResolvedValue(undefined),
            bounce: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: PostingService,
          useValue: {
            post: jest.fn().mockResolvedValue({ id: 'voucher-1', number: 1 }),
          },
        },
      ],
    }).compile();

    service = module.get<TreasuryService>(TreasuryService);
    cheques = module.get(ChequesService);
    posting = module.get(PostingService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should create a treasury account', async () => {
    const res = await service.createAccount({
      name: 'صندوق شرکت',
      type: 'CASH_DESK',
      balance: 10000000,
    });
    expect(res.name).toBe('صندوق شرکت');
    expect(prisma.treasuryAccount.create).toHaveBeenCalled();
  });

  it('should register a new Sayad cheque', async () => {
    const res = await service.registerCheque({
      number: '987654',
      sayadId: '9876543210987654',
      amount: 15000000,
      bankName: 'بانک صادرات',
      dueDate: new Date().toISOString(),
      customerId: 'cust-1',
    });
    expect(res.number).toBe('987654');
    expect(prisma.cheque.create).toHaveBeenCalled();
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: 'TREASURY_CHEQUE',
        lines: [
          expect.objectContaining({ account: 'CHEQUES', amount: 15000000 }),
          expect.objectContaining({
            account: 'CUSTOMERS',
            amount: -15000000,
            customerId: 'cust-1',
          }),
        ],
      }),
    );
    expect(prisma.customerLedger.create).toHaveBeenCalled();
  });

  it('چک دریافتی بدون مشتری ثبت نمی‌شود', async () => {
    await expect(
      service.registerCheque({
        number: '1',
        amount: 1000,
        bankName: 'ملت',
        dueDate: new Date().toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cheque.create).not.toHaveBeenCalled();
  });

  it('چک پرداختی با تأمین‌کننده سند اسناد پرداختنی می‌سازد', async () => {
    await service.registerCheque({
      number: 'P-1',
      chequeType: 'PAYABLE',
      amount: 5000000,
      bankName: 'ملت',
      dueDate: new Date().toISOString(),
      supplierId: 'sup-1',
    });

    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        lines: [
          expect.objectContaining({ account: 'SUPPLIERS', amount: 5000000 }),
          expect.objectContaining({
            account: 'CHEQUES_PAYABLE',
            amount: -5000000,
          }),
        ],
      }),
    );
  });

  it('شناسهٔ صیادی تکراری ثبت نمی‌شود', async () => {
    prisma.cheque.findFirst.mockResolvedValueOnce({ id: 'old', number: '111' });

    await expect(
      service.registerCheque({
        number: '987654',
        sayadId: '9876543210987654',
        amount: 15000000,
        bankName: 'بانک صادرات',
        dueDate: new Date().toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cheque.create).not.toHaveBeenCalled();
  });

  it('should deposit in-hand cheque to bank without attaching treasuryAccountId prematurely (#58)', async () => {
    const res = await service.depositCheque('ch-1', {
      targetAccountId: 'acc-1',
    });
    expect(res.status).toBe('DEPOSITED');
    expect(res.targetAccountId).toBe('acc-1');
    const postCall = posting.post.mock.calls[0]?.[1];
    expect(postCall?.lines?.[0]?.treasuryAccountId).toBeUndefined();
  });

  it('وصول چک دستیِ سپرده‌شده، treasuryAccountId را روی خط سند می‌نشاند (#58)', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ status: 'DEPOSITED', targetAccountId: 'acc-1' }),
    );

    const res = await service.clearCheque('ch-1', { targetAccountId: 'acc-1' });

    expect(res.status).toBe('CASHED');
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: 'TREASURY_CHEQUE',
        lines: [
          expect.objectContaining({
            account: 'BANK',
            amount: 25000000,
            treasuryAccountId: 'acc-1',
          }),
          expect.objectContaining({
            account: 'BANK',
            amount: -25000000,
          }),
        ],
      }),
    );
  });

  it('چک پرداختی قابل سپردن به بانک نیست', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ chequeType: 'PAYABLE' }),
    );

    await expect(
      service.depositCheque('ch-1', { targetAccountId: 'acc-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should clear receivable cheque and increment account balance', async () => {
    const res = await service.clearCheque('ch-1', { targetAccountId: 'acc-1' });

    expect(res.status).toBe('CASHED');
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { balance: { increment: 25000000 } } }),
    );
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'DEPOSIT',
          targetAccountId: 'acc-1',
        }),
      }),
    );
  });

  it('چک پرداختی هنگام وصول از حساب کسر می‌شود', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ chequeType: 'PAYABLE' }),
    );

    const res = await service.clearCheque('ch-1', { targetAccountId: 'acc-1' });

    expect(res.status).toBe('CASHED');
    expect(prisma.treasuryAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'acc-1', balance: { gte: 25000000 } },
        data: { balance: { decrement: 25000000 } },
      }),
    );
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'WITHDRAWAL',
          sourceAccountId: 'acc-1',
        }),
      }),
    );
  });

  it('وصول بدون حساب مقصد رد می‌شود', async () => {
    await expect(service.clearCheque('ch-1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('چک خرج‌شده قابل برگشت‌خوردن نیست', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ status: 'PASSED' }),
    );

    await expect(
      service.bounceCheque('ch-1', { bounceReason: 'نامعتبر' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('چک وصول‌شده دوباره قابل وصول نیست', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ status: 'CASHED' }),
    );

    await expect(
      service.clearCheque('ch-1', { targetAccountId: 'acc-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should bounce cheque with reason', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ status: 'DEPOSITED' }),
    );
    const res = await service.bounceCheque('ch-1', {
      bounceReason: 'کسر موجودی در تاریخ سررسید',
    });
    expect(res.status).toBe('BOUNCED');
    expect(res.bounceReason).toBe('کسر موجودی در تاریخ سررسید');
  });

  it('چک پرداختی خرج‌کردن به ثالث نمی‌شود', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ chequeType: 'PAYABLE' }),
    );

    await expect(
      service.endorseCheque('ch-1', { endorsedTo: 'تأمین‌کننده' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should transfer funds between treasury accounts', async () => {
    prisma.treasuryAccount.findUnique
      .mockResolvedValueOnce(account('acc-1', 50000000))
      .mockResolvedValueOnce(account('acc-2', 2000000));

    const res = await service.transferFunds({
      sourceAccountId: 'acc-1',
      targetAccountId: 'acc-2',
      amount: 5000000,
      description: 'تأمین وجه صندوق',
    });

    expect(res.amount).toBe(5000000);
    expect(res.transactionNumber).toMatch(/^TR-\d{4}-0001$/);
    expect(prisma.treasuryAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'acc-1', balance: { gte: 5000000 } },
      }),
    );
    expect(prisma.treasuryAccount.update).toHaveBeenCalledTimes(1);
  });

  it('انتقال با موجودی ناکافی انجام نمی‌شود', async () => {
    prisma.treasuryAccount.findUnique
      .mockResolvedValueOnce(account('acc-1', 1000))
      .mockResolvedValueOnce(account('acc-2', 0));
    prisma.treasuryAccount.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.transferFunds({
        sourceAccountId: 'acc-1',
        targetAccountId: 'acc-2',
        amount: 5000000,
        description: 'انتقال',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.treasuryAccount.update).not.toHaveBeenCalled();
    expect(prisma.treasuryTransaction.create).not.toHaveBeenCalled();
  });

  // ───────────────────────── پل حسابداری چک و انتقال ─────────────────────────

  it('سپردن چکِ فروش به سرویس چک واگذار می‌شود', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ paymentId: 'pay-1' }),
    );

    await service.depositCheque('ch-1', { targetAccountId: 'acc-1' });

    expect(cheques.deposit).toHaveBeenCalledWith('ch-1');
    expect(prisma.cheque.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { targetAccountId: 'acc-1' },
      }),
    );
  });

  it('وصول چکِ فروشِ سپرده‌شده به‌صورت اتمیک در یک تراکنش با سند BANK و موجودی بانک هم‌گام می‌شود (#52)', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ paymentId: 'pay-1', status: 'DEPOSITED' }),
    );

    const res = await service.clearCheque('ch-1', { targetAccountId: 'acc-1' });

    expect(cheques.cash).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { balance: { increment: 25000000 } } }),
    );
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'DEPOSIT',
          targetAccountId: 'acc-1',
          amount: 25000000,
        }),
      }),
    );
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: 'CHEQUE_CASHED',
        lines: [
          expect.objectContaining({
            account: 'BANK',
            amount: 25000000,
            treasuryAccountId: 'acc-1',
          }),
          expect.objectContaining({
            account: 'BANK',
            amount: -25000000,
          }),
        ],
      }),
    );
    expect(res.status).toBe('CASHED');
  });

  it('وصول مجدد چکِ فروشِ برگشتی (BOUNCED) در یک تراکنش مجاز است (#59)', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({
        paymentId: 'pay-1',
        status: 'BOUNCED',
        amount: null,
        payment: {
          amount: 12000000,
          invoice: {
            id: 'inv-1',
            number: 1001,
            customerId: 'cust-1',
            total: 12000000,
            paidAmount: 0,
            dueAmount: 12000000,
          },
        },
      }),
    );
    prisma.voucher.findFirst.mockResolvedValueOnce({ id: 'v-bounce-1' });

    const res = await service.clearCheque('ch-1', { targetAccountId: 'acc-1' });

    expect(res.status).toBe('CASHED');
    expect(prisma.customerLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId: 'cust-1',
          type: 'CHEQUE_CASHED',
          amount: -12000000,
        }),
      }),
    );
    expect(prisma.saleInvoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv-1' },
        data: {
          dueAmount: { decrement: 12000000 },
          paidAmount: { increment: 12000000 },
        },
      }),
    );
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: 'CHEQUE_CASHED',
        reversesVoucherId: 'v-bounce-1',
        lines: [
          expect.objectContaining({
            account: 'BANK',
            amount: 12000000,
            treasuryAccountId: 'acc-1',
          }),
          expect.objectContaining({
            account: 'CUSTOMERS',
            amount: -12000000,
            customerId: 'cust-1',
          }),
        ],
      }),
    );
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { balance: { increment: 12000000 } } }),
    );
  });

  it('مبالغ در انتقال و ایجاد حساب به عدد صحیح گرد می‌شوند تا با سند هم‌خوان بمانند (#60)', async () => {
    prisma.treasuryAccount.findUnique
      .mockResolvedValueOnce(account('acc-1', 50000000))
      .mockResolvedValueOnce(account('acc-2', 2000000));

    const res = await service.transferFunds({
      sourceAccountId: 'acc-1',
      targetAccountId: 'acc-2',
      amount: 1000.6,
      description: 'گردشدن انتقال',
    });

    expect(res.amount).toBe(1001);
    expect(prisma.treasuryAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'acc-1', balance: { gte: 1001 } },
        data: { balance: { decrement: 1001 } },
      }),
    );
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { balance: { increment: 1001 } } }),
    );
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        lines: [
          expect.objectContaining({ amount: 1001, treasuryAccountId: 'acc-2' }),
          expect.objectContaining({ amount: -1001, treasuryAccountId: 'acc-1' }),
        ],
      }),
    );
  });

  it('وصول چکِ فروشِ نزد صندوق بدون سپردن رد می‌شود', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ paymentId: 'pay-1', status: 'IN_HAND' }),
    );

    await expect(
      service.clearCheque('ch-1', { targetAccountId: 'acc-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(cheques.cash).not.toHaveBeenCalled();
  });

  it('برگشت چکِ فروش به سرویس چک واگذار می‌شود', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ receiptPaymentId: 'rp-1', status: 'DEPOSITED' }),
    );

    await service.bounceCheque('ch-1', { bounceReason: 'کسر موجودی' });

    expect(cheques.bounce).toHaveBeenCalledWith('ch-1', 'کسر موجودی');
    expect(prisma.cheque.update).not.toHaveBeenCalled();
  });

  it('خرج‌کردن چکِ فروش در خزانه مجاز نیست', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce(
      cheque({ paymentId: 'pay-1' }),
    );

    await expect(
      service.endorseCheque('ch-1', { endorsedTo: 'تأمین‌کننده' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('انتقال صندوق به بانک سند دفتری می‌سازد', async () => {
    prisma.treasuryAccount.findUnique
      .mockResolvedValueOnce(account('cash-1', 50000000, 'CASH_DESK'))
      .mockResolvedValueOnce(account('bank-1', 0, 'BANK'));

    await service.transferFunds({
      sourceAccountId: 'cash-1',
      targetAccountId: 'bank-1',
      amount: 5000000,
      description: 'واریز نقدی به بانک',
    });

    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        sourceType: 'TREASURY_TRANSFER',
        lines: [
          expect.objectContaining({ account: 'BANK', amount: 5000000 }),
          expect.objectContaining({ account: 'CASH', amount: -5000000 }),
        ],
      }),
    );
  });

  it('انتقال بین دو حساب بانکی هم سند تفصیلی می‌سازد', async () => {
    prisma.treasuryAccount.findUnique
      .mockResolvedValueOnce(account('bank-1', 50000000, 'BANK'))
      .mockResolvedValueOnce(account('bank-2', 0, 'BANK'));

    await service.transferFunds({
      sourceAccountId: 'bank-1',
      targetAccountId: 'bank-2',
      amount: 5000000,
      description: 'جابه‌جایی بین دو بانک',
    });

    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            account: 'BANK',
            amount: 5000000,
            treasuryAccountId: 'bank-2',
          }),
          expect.objectContaining({
            account: 'BANK',
            amount: -5000000,
            treasuryAccountId: 'bank-1',
          }),
        ],
      }),
    );
  });

  it('تغییر وضعیت صیادی چک با بررسی شناسه ۱۶ رقمی صیاد', async () => {
    prisma.cheque.findUnique.mockResolvedValueOnce({
      id: 'ch-sayad',
      sayadId: '1234567890123456',
      sayadStatus: 'UNREGISTERED',
    });
    prisma.cheque.findFirst.mockResolvedValueOnce(null);
    prisma.cheque.update.mockResolvedValueOnce({
      id: 'ch-sayad',
      sayadId: '1234567890123456',
      sayadStatus: 'CONFIRMED',
    });

    const updated = await service.updateSayadStatus('ch-sayad', 'CONFIRMED');
    expect(updated.sayadStatus).toBe('CONFIRMED');

    await expect(
      service.updateSayadStatus('ch-sayad', 'WRONG_STATUS'),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.cheque.findUnique.mockResolvedValueOnce({
      id: 'ch-sayad',
      sayadId: '123',
      sayadStatus: 'UNREGISTERED',
    });
    await expect(
      service.updateSayadStatus('ch-sayad', 'REGISTERED'),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 15-digit, 17-digit, and non-numeric Sayad IDs rejected in service
    for (const badId of ['123456789012345', '12345678901234567', '123456789012345X']) {
      prisma.cheque.findUnique.mockResolvedValueOnce({
        id: 'ch-sayad',
        sayadId: null,
        sayadStatus: 'UNREGISTERED',
      });
      await expect(
        service.updateSayadStatus('ch-sayad', 'REGISTERED', badId),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    // Valid lifecycle: UNREGISTERED -> REGISTERED -> CONFIRMED -> REJECTED
    for (const nextStatus of ['REGISTERED', 'CONFIRMED', 'REJECTED'] as const) {
      prisma.cheque.findUnique.mockResolvedValueOnce({
        id: 'ch-sayad',
        sayadId: '1234567890123456',
        sayadStatus: 'UNREGISTERED',
      });
      prisma.cheque.update.mockResolvedValueOnce({
        id: 'ch-sayad',
        sayadId: '1234567890123456',
        sayadStatus: nextStatus,
      });
      const res = await service.updateSayadStatus('ch-sayad', nextStatus);
      expect(res.sayadStatus).toBe(nextStatus);
    }

    // Cannot transition to REGISTERED or CONFIRMED when effectiveSayadId is missing
    for (const targetStatus of ['REGISTERED', 'CONFIRMED'] as const) {
      prisma.cheque.findUnique.mockResolvedValueOnce({
        id: 'ch-no-sayad',
        sayadId: null,
        sayadStatus: 'UNREGISTERED',
      });
      await expect(
        service.updateSayadStatus('ch-no-sayad', targetStatus),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('فیلتر چک‌های معوق با بازه زمانی هم‌زمان dueDate را بازنویسی نمی‌کند', async () => {
    prisma.cheque.findMany.mockResolvedValueOnce([]);
    await service.getCheques({
      isOverdue: true,
      fromDate: '2026-01-01',
      toDate: '2026-12-31',
    });

    const callArg = prisma.cheque.findMany.mock.calls[0][0];
    expect(callArg.where.dueDate).toEqual(
      expect.objectContaining({
        lt: expect.any(Date),
        gte: new Date('2026-01-01'),
        lte: new Date('2026-12-31'),
      }),
    );
  });

  it('چک دریافتی پرسنلی (customerId=null) در خزانه قابل سپردن، وصول و برگشت است', async () => {
    const empChequeInHand = cheque({
      id: 'ch-emp-1',
      amount: 3_000_000,
      customerId: null,
      receiptPaymentId: 'rp-emp-1',
      status: 'IN_HAND',
      receiptPayment: {
        amount: 3_000_000,
        receipt: {
          id: 'rec-emp-1',
          number: 77,
          receiptKind: 'EMPLOYEE',
          customerId: null,
        },
      },
    });

    // 1. Deposit without delegating to ChequesService
    prisma.cheque.findUnique.mockResolvedValueOnce(empChequeInHand);
    prisma.treasuryAccount.findUnique.mockResolvedValueOnce(
      account('bank-1', 0, 'BANK'),
    );
    prisma.cheque.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.cheque.update.mockResolvedValueOnce({
      ...empChequeInHand,
      status: 'DEPOSITED',
      targetAccountId: 'bank-1',
    });

    const deposited = await service.depositCheque('ch-emp-1', {
      targetAccountId: 'bank-1',
    });
    expect(cheques.deposit).not.toHaveBeenCalled();
    expect(deposited.status).toBe('DEPOSITED');
    expect(posting.post).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        lines: [
          expect.objectContaining({ account: 'BANK', amount: 3_000_000 }),
          expect.objectContaining({ account: 'CHEQUES', amount: -3_000_000 }),
        ],
      }),
    );

    // 2. Clear deposited employee cheque cleanly
    prisma.cheque.findUnique.mockResolvedValueOnce({
      ...empChequeInHand,
      status: 'DEPOSITED',
      targetAccountId: 'bank-1',
    });
    prisma.treasuryAccount.findUnique.mockResolvedValueOnce(
      account('bank-1', 0, 'BANK'),
    );
    prisma.cheque.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.cheque.update.mockResolvedValueOnce({
      ...empChequeInHand,
      status: 'CASHED',
      targetAccountId: 'bank-1',
    });

    const cleared = await service.clearCheque('ch-emp-1', {
      targetAccountId: 'bank-1',
    });
    expect(cleared.status).toBe('CASHED');
    expect(prisma.treasuryAccount.update).toHaveBeenCalledWith({
      where: { id: 'bank-1' },
      data: { balance: { increment: 3_000_000 } },
    });
    expect(prisma.customerLedger.create).not.toHaveBeenCalled();

    // 3. Bounce employee cheque posts STAFF_ADVANCE instead of CUSTOMERS
    prisma.cheque.findUnique.mockResolvedValueOnce(empChequeInHand);
    prisma.cheque.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.cheque.update.mockResolvedValueOnce({
      ...empChequeInHand,
      status: 'BOUNCED',
    });

    const bounced = await service.bounceCheque('ch-emp-1', {
      bounceReason: 'عدم موجودی',
    });
    expect(cheques.bounce).not.toHaveBeenCalled();
    expect(bounced.status).toBe('BOUNCED');
    expect(posting.post).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            account: 'STAFF_ADVANCE',
            amount: 3_000_000,
          }),
          expect.objectContaining({
            account: 'CHEQUES',
            amount: -3_000_000,
          }),
        ],
      }),
    );
  });
});
