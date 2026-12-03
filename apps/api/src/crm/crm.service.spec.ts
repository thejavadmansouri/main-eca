/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CrmService } from './crm.service';
import { PrismaService } from '../prisma/prisma.service';
import { jalaliYearOf, ticketPrefix } from '../common/ticket-number';

/** پریزمای ساختگی با همان متدهایی که سرویس صدا می‌زند. */
function makePrismaMock() {
  const prisma: any = {
    crmLead: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    crmLeadActivity: {
      create: jest.fn(),
      createMany: jest.fn(),
    },
    customer: { findUnique: jest.fn() },
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    customerTicket: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    customerTicketMessage: { create: jest.fn() },
  };

  // هم شکل آرایه‌ای و هم callback را پشتیبانی می‌کند.
  prisma.$transaction = jest.fn(async (arg: unknown) => {
    if (typeof arg === 'function')
      return (arg as (tx: unknown) => unknown)(prisma);
    return Promise.all(arg as Promise<unknown>[]);
  });

  return prisma;
}

function uniqueError() {
  return new Prisma.PrismaClientKnownRequestError('duplicate', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

describe('CrmService', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let service: CrmService;

  beforeEach(() => {
    prisma = makePrismaMock();
    service = new CrmService(prisma as unknown as PrismaService);
  });

  describe('updateLead', () => {
    it('فقط کلیدهای ارسال‌شده را تغییر می‌دهد و تغییر مرحله را ثبت می‌کند', async () => {
      prisma.crmLead.findUnique.mockResolvedValue({
        id: 'lead-1',
        stage: 'LEAD',
        probability: 50,
        assignedUserId: null,
      });
      prisma.crmLead.update.mockResolvedValue({
        id: 'lead-1',
        stage: 'QUOTATION',
      });
      prisma.crmLeadActivity.createMany.mockResolvedValue({ count: 1 });

      await service.updateLead(
        'lead-1',
        { title: '  پروژه جدید  ', stage: 'QUOTATION' },
        'سارا',
      );

      const updateArg = prisma.crmLead.update.mock.calls[0][0];
      expect(updateArg.data).toMatchObject({
        title: 'پروژه جدید',
        stage: 'QUOTATION',
      });
      // فیلدهای ارسال‌نشده نباید در payload باشند.
      expect(updateArg.data).not.toHaveProperty('estimatedValue');
      expect(updateArg.data).not.toHaveProperty('probability');

      const events = prisma.crmLeadActivity.createMany.mock.calls[0][0].data;
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            leadId: 'lead-1',
            activityType: 'STATUS_CHANGE',
            operatorName: 'سارا',
          }),
        ]),
      );
    });

    it('با خروج از مرحلهٔ LOST دلیل باخت پاک می‌شود', async () => {
      prisma.crmLead.findUnique.mockResolvedValue({
        id: 'lead-1',
        stage: 'LOST',
        probability: 0,
        assignedUserId: null,
      });
      prisma.crmLead.update.mockResolvedValue({
        id: 'lead-1',
        stage: 'NEGOTIATION',
      });
      prisma.crmLeadActivity.createMany.mockResolvedValue({ count: 1 });

      await service.updateLead('lead-1', { stage: 'NEGOTIATION' });

      const data = prisma.crmLead.update.mock.calls[0][0].data;
      expect(data.lostReason).toBeNull();
    });

    it('مشتری نامعتبر خطای ۴۰۰ می‌دهد نه ۵۰۰', async () => {
      prisma.crmLead.findUnique.mockResolvedValue({
        id: 'lead-1',
        stage: 'LEAD',
        probability: 50,
        assignedUserId: null,
      });
      prisma.customer.findUnique.mockResolvedValue(null);

      await expect(
        service.updateLead('lead-1', { customerId: 'missing' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('پروندهٔ ناموجود خطای ۴۰۴ می‌دهد', async () => {
      prisma.crmLead.findUnique.mockResolvedValue(null);
      await expect(service.updateLead('x', {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('archiveLead', () => {
    it('تاریخ بایگانی می‌گذارد و تاریخچه ثبت می‌کند', async () => {
      prisma.crmLead.findUnique.mockResolvedValue({
        id: 'lead-1',
        archivedAt: null,
      });
      prisma.crmLead.update.mockResolvedValue({
        id: 'lead-1',
        archivedAt: new Date(),
      });
      prisma.crmLeadActivity.create.mockResolvedValue({});

      await service.archiveLead('lead-1', 'مدیر');

      expect(
        prisma.crmLead.update.mock.calls[0][0].data.archivedAt,
      ).toBeInstanceOf(Date);
      expect(prisma.crmLeadActivity.create).toHaveBeenCalledTimes(1);
    });

    it('بایگانی دوباره، رکورد را دست نمی‌زند', async () => {
      prisma.crmLead.findUnique.mockResolvedValue({
        id: 'lead-1',
        archivedAt: new Date(),
      });

      await service.archiveLead('lead-1');

      expect(prisma.crmLead.update).not.toHaveBeenCalled();
    });
  });

  describe('createTicket — شماره‌گذاری امن', () => {
    const year = jalaliYearOf();
    const prefix = ticketPrefix(year);

    beforeEach(() => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1' });
      prisma.customerTicket.create.mockResolvedValue({ id: 'ticket-1' });
    });

    it('شمارهٔ بعدی را از بزرگ‌ترین شمارهٔ موجود می‌سازد', async () => {
      prisma.customerTicket.findMany.mockResolvedValue([
        { ticketNumber: `${prefix}0003` },
        { ticketNumber: `${prefix}0007` },
      ]);

      await service.createTicket(
        { customerId: 'customer-1', subject: 'گارانتی', message: 'متن' },
        'مشتری',
      );

      expect(
        prisma.customerTicket.create.mock.calls[0][0].data.ticketNumber,
      ).toBe(`${prefix}0008`);
    });

    it('در تداخل یکتایی، شمارهٔ بعدی را دوباره می‌سازد', async () => {
      prisma.customerTicket.findMany
        .mockResolvedValueOnce([{ ticketNumber: `${prefix}0003` }])
        .mockResolvedValueOnce([
          { ticketNumber: `${prefix}0003` },
          { ticketNumber: `${prefix}0004` },
        ]);
      prisma.customerTicket.create
        .mockRejectedValueOnce(uniqueError())
        .mockResolvedValueOnce({ id: 'ticket-2' });

      const result = await service.createTicket(
        { customerId: 'customer-1', subject: 'گارانتی', message: 'متن' },
        'مشتری',
      );

      expect(result).toMatchObject({ id: 'ticket-2' });
      expect(
        prisma.customerTicket.create.mock.calls[1][0].data.ticketNumber,
      ).toBe(`${prefix}0005`);
    });

    it('بعد از چند تداخل پیاپی، خطای ۴۰۹ می‌دهد نه حلقهٔ بی‌پایان', async () => {
      prisma.customerTicket.findMany.mockResolvedValue([
        { ticketNumber: `${prefix}0003` },
      ]);
      prisma.customerTicket.create.mockRejectedValue(uniqueError());

      await expect(
        service.createTicket(
          { customerId: 'customer-1', subject: 'گارانتی', message: 'متن' },
          'مشتری',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.customerTicket.create).toHaveBeenCalledTimes(5);
    });

    it('تیکت بدون متن اولیه پذیرفته نمی‌شود', async () => {
      await expect(
        service.createTicket({
          customerId: 'customer-1',
          subject: 'گارانتی',
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('replyTicket', () => {
    it('پاسخ کارشناس وضعیت را در انتظار مشتری می‌گذارد و SLA را ثبت می‌کند', async () => {
      prisma.customerTicket.findUnique.mockResolvedValue({
        id: 'ticket-1',
        status: 'OPEN',
        firstResponseAt: null,
      });
      prisma.customerTicketMessage.create.mockResolvedValue({ id: 'm1' });
      prisma.customerTicket.update.mockResolvedValue({ id: 'ticket-1' });

      await service.replyTicket('ticket-1', {
        senderType: 'STAFF',
        senderName: 'کارشناس',
        message: 'در حال بررسی',
      });

      const data = prisma.customerTicket.update.mock.calls[0][0].data;
      expect(data.status).toBe('WAITING_CUSTOMER');
      expect(data.firstResponseAt).toBeInstanceOf(Date);
      expect(
        prisma.customerTicketMessage.create.mock.calls[0][0].data,
      ).toMatchObject({
        isInternal: false,
      });
    });

    it('یادداشت داخلی وضعیت و SLA را تغییر نمی‌دهد', async () => {
      prisma.customerTicket.findUnique.mockResolvedValue({
        id: 'ticket-1',
        status: 'IN_PROGRESS',
        firstResponseAt: new Date('2026-01-01'),
      });
      prisma.customerTicketMessage.create.mockResolvedValue({ id: 'm1' });
      prisma.customerTicket.update.mockResolvedValue({ id: 'ticket-1' });

      await service.replyTicket('ticket-1', {
        senderType: 'STAFF',
        senderName: 'کارشناس',
        message: 'یادداشت تیم',
        isInternal: true,
      });

      const data = prisma.customerTicket.update.mock.calls[0][0].data;
      expect(data).toEqual({});
      expect(
        prisma.customerTicketMessage.create.mock.calls[0][0].data,
      ).toMatchObject({
        isInternal: true,
      });
    });
  });
});
