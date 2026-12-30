/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { ClientPortalService } from './client-portal.service';
import { PrismaService } from '../prisma/prisma.service';

function makePrismaMock() {
  const prisma: any = {
    customer: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    customerClubSettings: { findUnique: jest.fn() },
    customerLedger: { aggregate: jest.fn(), findMany: jest.fn() },
    appointment: { findMany: jest.fn().mockResolvedValue([]) },
    productionOrder: { findMany: jest.fn() },
    saleInvoice: { findMany: jest.fn() },
    receipt: { findMany: jest.fn() },
    cheque: { findMany: jest.fn() },
    customerTicket: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    customerTicketMessage: { create: jest.fn() },
    staffNotification: { create: jest.fn() },
  };

  prisma.$transaction = jest.fn(async (arg: unknown) => {
    if (typeof arg === 'function')
      return (arg as (tx: unknown) => unknown)(prisma);
    return Promise.all(arg as Promise<unknown>[]);
  });

  return prisma;
}

describe('ClientPortalService.replyClientTicket', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let service: ClientPortalService;

  beforeEach(() => {
    prisma = makePrismaMock();
    service = new ClientPortalService(
      prisma as unknown as PrismaService,
      {} as never,
    );
  });

  it('متن خالی را رد می‌کند', async () => {
    await expect(
      service.replyClientTicket('cust-1', 'ticket-1', { message: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.customerTicket.findFirst).not.toHaveBeenCalled();
  });

  it('تیکتِ مشتری دیگر (یا ناموجود) را ۴۰۴ می‌کند', async () => {
    prisma.customerTicket.findFirst.mockResolvedValue(null);

    await expect(
      service.replyClientTicket('cust-1', 'ticket-1', { message: 'سلام' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    // جست‌وجو همیشه با شناسهٔ مشتری محدود می‌شود تا تیکت دیگران دیده نشود.
    expect(prisma.customerTicket.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ticket-1', customerId: 'cust-1' },
      }),
    );
  });

  it('پاسخ به تیکت بسته‌شده را رد می‌کند', async () => {
    prisma.customerTicket.findFirst.mockResolvedValue({
      id: 'ticket-1',
      status: 'CLOSED',
    });

    await expect(
      service.replyClientTicket('cust-1', 'ticket-1', { message: 'سلام' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('پاسخ را ثبت می‌کند، تیکت را باز می‌کند و مسئول را اعلان می‌دهد', async () => {
    prisma.customerTicket.findFirst.mockResolvedValue({
      id: 'ticket-1',
      status: 'WAITING_CUSTOMER',
      ticketNumber: 'TCK-1405-0001',
      subject: 'ریگلاژ درب',
      assignedUserId: 'user-1',
    });
    prisma.customer.findUnique.mockResolvedValue({
      firstName: 'علی',
      lastName: 'رضایی',
    });
    prisma.customerTicketMessage.create.mockResolvedValue({
      id: 'msg-1',
      message: 'سلام',
    });
    prisma.customerTicket.update.mockResolvedValue({ id: 'ticket-1' });
    prisma.staffNotification.create.mockResolvedValue({ id: 'n-1' });

    const result = await service.replyClientTicket('cust-1', 'ticket-1', {
      message: '  سلام  ',
    });

    expect(result).toEqual({ id: 'msg-1', message: 'سلام' });
    expect(prisma.customerTicketMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ticketId: 'ticket-1',
        senderType: 'CLIENT',
        senderName: 'علی رضایی',
        message: 'سلام',
        isInternal: false,
      }),
    });
    expect(prisma.customerTicket.update).toHaveBeenCalledWith({
      where: { id: 'ticket-1' },
      data: { status: 'IN_PROGRESS', resolvedAt: null, closedAt: null },
    });
    expect(prisma.staffNotification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        recipientId: 'user-1',
        linkUrl: '/admin/crm',
      }),
    });
  });

  it('نبود مسئول مانع ثبت پاسخ نمی‌شود', async () => {
    prisma.customerTicket.findFirst.mockResolvedValue({
      id: 'ticket-1',
      status: 'OPEN',
      ticketNumber: 'TCK-1405-0002',
      subject: 'لولا',
      assignedUserId: null,
    });
    prisma.customer.findUnique.mockResolvedValue({
      firstName: 'سارا',
      lastName: null,
    });
    prisma.customerTicketMessage.create.mockResolvedValue({ id: 'msg-2' });
    prisma.customerTicket.update.mockResolvedValue({ id: 'ticket-1' });

    await service.replyClientTicket('cust-1', 'ticket-1', { message: 'سلام' });

    expect(prisma.staffNotification.create).not.toHaveBeenCalled();
  });
});

describe('ClientPortalService — Auth & Data Isolation (#14, #16)', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let jwt: { signAsync: jest.Mock };
  let smsSender: { sendOtp: jest.Mock };
  let service: ClientPortalService;

  beforeEach(() => {
    prisma = makePrismaMock();
    jwt = { signAsync: jest.fn().mockResolvedValue('portal-jwt-token') };
    smsSender = {
      sendOtp: jest.fn().mockResolvedValue({ ok: true, provider: 'kavenegar' }),
    };
    service = new ClientPortalService(
      prisma as unknown as PrismaService,
      jwt as never,
      smsSender as never,
    );
  });

  it('sendOtp حساب‌های دارای portalCanLogin=false را رد می‌کند و devOtpCode برنمی‌گرداند (#14)', async () => {
    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-disabled',
      firstName: 'علی',
      lastName: 'محمدی',
      portalCanLogin: false,
    });

    await expect(
      service.sendOtp({ phone: '09121112233' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.customer.update).not.toHaveBeenCalled();

    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-ok',
      firstName: 'علی',
      lastName: 'محمدی',
      portalCanLogin: true,
    });
    prisma.customer.update.mockResolvedValueOnce({ id: 'cust-ok' });

    const res = await service.sendOtp({ phone: '09121112233' });
    expect(res.success).toBe(true);
    expect('devOtpCode' in res).toBe(false);
    expect(JSON.stringify(res)).not.toContain('devOtpCode');
    expect(smsSender.sendOtp).toHaveBeenCalledWith(
      '09121112233',
      expect.stringMatching(/^\d{5}$/),
      true,
    );

    // Fails closed if SMS gateway is unconfigured / inactive instead of fake console success
    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-ok',
      firstName: 'علی',
      lastName: 'محمدی',
      portalCanLogin: true,
    });
    prisma.customer.update.mockResolvedValueOnce({ id: 'cust-ok' });
    smsSender.sendOtp.mockResolvedValueOnce({
      ok: false,
      provider: 'console',
      detail: 'NO_LIVE_PROVIDER',
    });
    await expect(service.sendOtp({ phone: '09121112233' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('loginOtp کد مستر 123456 و حساب غیرفعال را رد و فقط کد واقعی منقضی‌نشده را می‌پذیرد (#14)', async () => {
    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-1',
      firstName: 'رضا',
      lastName: 'کریمی',
      portalCanLogin: true,
      portalOtpCode: '54321',
      portalOtpExpiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.loginOtp({ phone: '09121112233', code: '123456' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-disabled',
      portalCanLogin: false,
      portalOtpCode: '54321',
      portalOtpExpiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.loginOtp({ phone: '09121112233', code: '54321' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-1',
      firstName: 'رضا',
      lastName: 'کریمی',
      portalCanLogin: true,
      portalOtpCode: '54321',
      portalOtpExpiresAt: new Date(Date.now() + 60_000),
      creditLimit: 0,
      creditDays: 0,
      loyaltyTier: null,
      loyaltyPoints: 0,
    });
    prisma.customer.update.mockResolvedValueOnce({ id: 'cust-1' });

    const ok = await service.loginOtp({ phone: '09121112233', code: '54321' });
    expect(ok.token).toBe('portal-jwt-token');
    expect(prisma.customer.update).toHaveBeenCalledWith({
      where: { id: 'cust-1' },
      data: { portalOtpCode: null, portalOtpExpiresAt: null },
    });
  });

  it('loginPassword رمز هش‌شده argon2 را تایید، رمز خام را رد و حساب غیرفعال را مسدود می‌کند (#14)', async () => {
    const hash = await argon2.hash('StrongPass!99');

    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-disabled',
      portalCanLogin: false,
      portalPassword: hash,
    });
    await expect(
      service.loginPassword({ phone: '09121112233', password: 'StrongPass!99' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    // رمز ذخیره شده به صورت متن ساده دیگر پذیرفته نمی‌شود.
    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-plain',
      portalCanLogin: true,
      portalPassword: 'StrongPass!99',
    });
    await expect(
      service.loginPassword({ phone: '09121112233', password: 'StrongPass!99' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.customer.findFirst.mockResolvedValueOnce({
      id: 'cust-1',
      firstName: 'سارا',
      lastName: 'راد',
      portalCanLogin: true,
      portalPassword: hash,
      creditLimit: 10_000_000,
      creditDays: 30,
      loyaltyTier: null,
      loyaltyPoints: 5,
    });

    const ok = await service.loginPassword({
      phone: '09121112233',
      password: 'StrongPass!99',
    });
    expect(ok.token).toBe('portal-jwt-token');
    expect(ok.customer.id).toBe('cust-1');
  });

  it('شماره‌های کوتاه یا خالی هرگز به مشتری تصادفی متصل نمی‌شوند', async () => {
    for (const shortPhone of ['', '   ', '09', '12345', '0912345']) {
      await expect(
        service.sendOtp({ phone: shortPhone }),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        service.loginOtp({ phone: shortPhone, code: '12345' }),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        service.loginPassword({ phone: shortPhone, password: 'secret' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    }

    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
  });

  it('getStatement هرگز چک ساختگی mock-sayad-1 برنمی‌گرداند و مبلغ واقعی چک را از پیوندها می‌خواند (#16)', async () => {
    prisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-1',
      creditLimit: 0,
      creditDays: 0,
    });
    prisma.customerLedger.findMany.mockResolvedValueOnce([]);
    prisma.saleInvoice.findMany.mockResolvedValueOnce([]);
    prisma.receipt.findMany.mockResolvedValueOnce([]);
    prisma.customerLedger.aggregate.mockResolvedValueOnce({ _sum: { amount: 0 } });
    prisma.cheque.findMany.mockResolvedValueOnce([
      {
        id: 'ch-real-1',
        number: '887766',
        sayadId: '1234567890123456',
        amount: null,
        bankName: 'ملت',
        dueDate: new Date('2026-12-20T00:00:00Z'),
        status: 'DEPOSITED',
        payment: { amount: 45_000_000 },
        receiptPayment: null,
      },
    ]);

    const statement = await service.getStatement('cust-1');
    expect(JSON.stringify(statement)).not.toContain('mock-sayad-1');
    expect(statement.pendingCheques).toHaveLength(1);
    expect(statement.pendingCheques[0].amount).toBe(45_000_000);

    prisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-2',
      creditLimit: 0,
      creditDays: 0,
    });
    prisma.customerLedger.findMany.mockResolvedValueOnce([]);
    prisma.saleInvoice.findMany.mockResolvedValueOnce([]);
    prisma.receipt.findMany.mockResolvedValueOnce([]);
    prisma.customerLedger.aggregate.mockResolvedValueOnce({ _sum: { amount: 0 } });
    prisma.cheque.findMany.mockResolvedValueOnce([]);

    const emptyStatement = await service.getStatement('cust-2');
    expect(emptyStatement.pendingCheques).toEqual([]);
  });

  it('getDashboardData سفارش‌های تولید را اکیداً با customerId فیلتر می‌کند (#16)', async () => {
    prisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-1',
      firstName: 'مریم',
      lastName: 'اکبری',
      creditLimit: 0,
      creditDays: 0,
      loyaltyTier: null,
      loyaltyPoints: 0,
      walletTransactions: [],
    });
    prisma.customerClubSettings.findUnique.mockResolvedValueOnce({ pointToRialRate: 1000 });
    prisma.customerLedger.aggregate.mockResolvedValueOnce({ _sum: { amount: 0 } });
    prisma.productionOrder.findMany.mockResolvedValueOnce([]);
    prisma.customerTicket.count.mockResolvedValueOnce(0);

    await service.getDashboardData('cust-1');
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ customerId: 'cust-1', status: { in: ['SCHEDULED', 'CONFIRMED'] } }),
      select: { id: true, startTime: true, endTime: true, type: { select: { title: true } } },
    }));

    expect(prisma.productionOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { customerId: 'cust-1' },
      }),
    );
  });

  it('جمع خرید و پرداخت کل تاریخچه، وصول چک و شمارش دقیق سفارش‌های فعال را بدون محدودیت ۲۰تایی برمی‌گرداند (باگ ۳۵)', async () => {
    const fullPrisma: any = {
      ...makePrismaMock(),
      saleInvoice: {
        findMany: jest.fn().mockResolvedValue([{ id: 'inv-recent', total: 10_000_000 }]),
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: 250_000_000 } }),
      },
      receipt: {
        findMany: jest.fn().mockResolvedValue([{ id: 'rec-recent', amount: 5_000_000 }]),
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 20_000_000 } }),
      },
      receiptPayment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 80_000_000 } }),
      },
      payment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 50_000_000 } }),
      },
      cheque: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(24),
      },
      appointment: { findMany: jest.fn().mockResolvedValue([]) },
      productionOrder: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'o-1', status: 'CANCELLED', createdAt: new Date() },
        ]),
        count: jest.fn().mockResolvedValue(14),
      },
    };
    const fullSvc = new ClientPortalService(
      fullPrisma as unknown as PrismaService,
      {} as never,
    );

    fullPrisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-vip',
      creditLimit: 500_000_000,
      creditDays: 30,
    });
    fullPrisma.customerLedger.findMany.mockResolvedValueOnce([]);
    fullPrisma.customerLedger.aggregate.mockResolvedValueOnce({ _sum: { amount: 100_000_000 } });

    const stmt = await fullSvc.getStatement('cust-vip');
    expect(stmt.totalPurchases).toBe(250_000_000); // کل تاریخچه، نه فقط ۱۰م اخیر
    expect(stmt.totalPayments).toBe(150_000_000); // ۸۰م رسید + ۵۰م پرداخت فاکتور + ۲۰م رسید قدیمی بدون ردیف
    expect(stmt.pendingChequesCount).toBe(24); // بیش از ۲۰ چک، نه محدود به length آرایه

    // تایید فیلتر وضعیت چک وصول‌شده/خرج‌شده و روش نقد/کارت (بدون چک در جریان یا برگشتی)
    expect(fullPrisma.receiptPayment.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { method: { in: ['CASH', 'CARD'] } },
            { cheque: { status: { in: ['CASHED', 'PASSED'] } } },
          ],
        }),
      }),
    );

    fullPrisma.customer.findUnique.mockResolvedValueOnce({
      id: 'cust-vip',
      firstName: 'رضا',
      lastName: 'امیری',
      creditLimit: 0,
      creditDays: 0,
      loyaltyTier: null,
      loyaltyPoints: 0,
      walletTransactions: [],
    });
    fullPrisma.customerClubSettings.findUnique.mockResolvedValueOnce({ pointToRialRate: 1000 });
    fullPrisma.customerLedger.aggregate.mockResolvedValueOnce({ _sum: { amount: 0 } });
    fullPrisma.customerTicket.count.mockResolvedValueOnce(2);

    const dash = await fullSvc.getDashboardData('cust-vip');
    expect(dash.activeOrdersCount).toBe(14);
    expect(fullPrisma.productionOrder.count).toHaveBeenCalledWith({
      where: { customerId: 'cust-vip', status: { notIn: ['COMPLETED', 'CANCELLED'] } },
    });
  });
});
