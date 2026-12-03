/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ClientPortalService } from './client-portal.service';
import { PrismaService } from '../prisma/prisma.service';

function makePrismaMock() {
  const prisma: any = {
    customer: { findUnique: jest.fn() },
    customerTicket: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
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
