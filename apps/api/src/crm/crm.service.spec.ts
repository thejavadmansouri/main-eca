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
      findMany: jest.fn(),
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

    it('پاسخ علنی به تیکت CLOSED رد می‌شود، یادداشت داخلی مجاز است و پاسخ به تیکت RESOLVED مهرهای پایان را پاک می‌کند (باگ ۳۶)', async () => {
      prisma.customerTicket.findUnique.mockResolvedValueOnce({
        id: 'ticket-closed',
        status: 'CLOSED',
        closedAt: new Date('2026-01-05'),
        resolvedAt: new Date('2026-01-05'),
      });
      await expect(
        service.replyTicket('ticket-closed', {
          senderType: 'STAFF',
          senderName: 'کارشناس',
          message: 'پاسخ روی تیکت بسته',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      // یادداشت داخلی روی تیکت بسته مجاز است و وضعیت/تاریخ را تغییر نمی‌دهد
      prisma.customerTicket.findUnique.mockResolvedValueOnce({
        id: 'ticket-closed',
        status: 'CLOSED',
      });
      prisma.customerTicketMessage.create.mockResolvedValueOnce({ id: 'm-int' });
      prisma.customerTicket.update.mockResolvedValueOnce({ id: 'ticket-closed' });
      await service.replyTicket('ticket-closed', {
        senderType: 'STAFF',
        senderName: 'کارشناس',
        message: 'یادداشت داخلی پیگیری',
        isInternal: true,
      });
      expect(prisma.customerTicket.update.mock.calls[0][0].data).toEqual({});

      // پاسخ کارشناس به تیکت RESOLVED باید resolvedAt و closedAt را پاک کند
      prisma.customerTicket.findUnique.mockResolvedValueOnce({
        id: 'ticket-res',
        status: 'RESOLVED',
        resolvedAt: new Date('2026-01-04'),
        closedAt: new Date('2026-01-04'),
        firstResponseAt: new Date('2026-01-02'),
      });
      prisma.customerTicketMessage.create.mockResolvedValueOnce({ id: 'm-reopen' });
      prisma.customerTicket.update.mockResolvedValueOnce({ id: 'ticket-res' });
      await service.replyTicket('ticket-res', {
        senderType: 'STAFF',
        senderName: 'کارشناس',
        message: 'بررسی مجدد انجام شد',
      });
      expect(prisma.customerTicket.update.mock.calls[1][0].data).toMatchObject({
        status: 'WAITING_CUSTOMER',
        resolvedAt: null,
        closedAt: null,
      });
    });
  });

  describe('createLead — ذخیرهٔ متن صوتی (sourceTranscript)', () => {
    it('sourceTranscript را ذخیره می‌کند و در صورت نبود منبع، منبع را VOICE می‌گذارد', async () => {
      prisma.crmLead.create.mockResolvedValue({ id: 'lead-voice-1' });

      await service.createLead({
        title: 'کابینت مدرن — آقای رضایی',
        contactName: 'آقای رضایی',
        contactPhone: '09123456789',
        sourceTranscript: '  تماس صوتی با آقای رضایی برای کابینت  ',
      });

      expect(prisma.crmLead.create.mock.calls[0][0].data).toMatchObject({
        source: 'VOICE',
        sourceTranscript: 'تماس صوتی با آقای رضایی برای کابینت',
      });
    });
  });

  describe('getAnalytics — قیف فروش، پیش‌بینی وزنی و پیگیری‌ها', () => {
    it('نرخ تبدیل، ارزش وزنی، و تعداد پیگیری‌های سررسید را دقیق محاسبه می‌کند', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const yesterday = new Date('2026-06-14T10:00:00.000Z');
      const todayAfternoon = new Date('2026-06-15T14:00:00.000Z');
      const nextWeek = new Date('2026-06-22T10:00:00.000Z');

      prisma.crmLead.findMany.mockResolvedValue([
        {
          id: '1',
          stage: 'LEAD',
          estimatedValue: 1_000_000_000,
          probability: 20,
          nextFollowUp: yesterday,
        },
        {
          id: '2',
          stage: 'QUOTATION',
          estimatedValue: 2_000_000_000,
          probability: 50,
          nextFollowUp: todayAfternoon,
        },
        {
          id: '3',
          stage: 'WON',
          estimatedValue: 3_000_000_000,
          probability: 100,
          nextFollowUp: nextWeek,
        },
        {
          id: '4',
          stage: 'LOST',
          estimatedValue: 500_000_000,
          probability: 0,
          nextFollowUp: yesterday,
        },
      ]);

      const analytics = await service.getAnalytics(now);

      expect(analytics.totalLeads).toBe(4);
      expect(analytics.activeLeads).toBe(2);
      expect(analytics.wonLeads).toBe(1);
      expect(analytics.lostLeads).toBe(1);
      expect(analytics.winRatePercent).toBe(50);
      expect(analytics.totalPipelineValue).toBe(6_000_000_000);
      // 1B*0.2 + 2B*0.5 + 3B*1.0 = 0.2B + 1.0B + 3.0B = 4.2B
      expect(analytics.weightedForecastValue).toBe(4_200_000_000);
      expect(analytics.followUpsOverdue).toBe(1);
      expect(analytics.followUpsDueToday).toBe(1);
      expect(analytics.followUpsDueCount).toBe(2);

      const quotationStage = analytics.byStage.find(
        (s) => s.stage === 'QUOTATION',
      );
      expect(quotationStage).toMatchObject({
        count: 1,
        totalValue: 2_000_000_000,
        weightedValue: 1_000_000_000,
      });
    });
  });
});
