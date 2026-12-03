import { AppointmentsRemindersService } from './appointments-reminders.service';

function makeDb() {
  return {
    appointmentReminder: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
  } as any;
}

function makeAdapters() {
  const smsSender = {
    sendText: jest.fn(),
    getDeliveryReceipt: jest.fn(),
  } as any;
  const emailService = {
    queue: jest.fn(),
    sendById: jest.fn(),
    getDeliveryReceipt: jest.fn(),
  } as any;
  return { smsSender, emailService };
}

function smsReminder(
  id: string,
  sentAt: string,
  providerId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    channel: 'SMS',
    status: 'SENT',
    sentAt: new Date(sentAt),
    smsMessageId: `sms-${id}`,
    emailMessageId: null,
    smsMessage: { id: `sms-${id}`, providerId },
    emailMessage: null,
    ...overrides,
  };
}

describe('AppointmentsRemindersService.reconcileDeliveryReceipts pagination', () => {
  it('advances past a stuck oldest page so newer reminders are eventually checked', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const old1 = smsReminder(
      'r-old-1',
      '2031-04-15T08:00:00.000Z',
      'provider-old-1',
    );
    const old2 = smsReminder(
      'r-old-2',
      '2031-04-15T08:01:00.000Z',
      'provider-old-2',
    );
    const newer = smsReminder(
      'r-new',
      '2031-04-15T09:00:00.000Z',
      'provider-new',
    );
    const deliveredAt = new Date('2031-04-15T09:05:00.000Z');

    db.appointmentReminder.findMany.mockImplementation((args: any) =>
      Promise.resolve(Array.isArray(args?.where?.AND) ? [newer] : [old1, old2]),
    );
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 1 });
    smsSender.getDeliveryReceipt.mockImplementation((providerId: string) =>
      Promise.resolve(
        providerId === 'provider-new'
          ? { status: 'DELIVERED', deliveredAt }
          : { status: 'UNKNOWN' },
      ),
    );

    const first = await svc.reconcileDeliveryReceipts({ limit: 2 });
    const second = await svc.reconcileDeliveryReceipts({ limit: 2 });

    expect(first).toEqual({
      checked: 2,
      delivered: 0,
      failed: 0,
      pending: 2,
    });
    expect(second).toEqual({
      checked: 1,
      delivered: 1,
      failed: 0,
      pending: 0,
    });

    const firstPageArgs = db.appointmentReminder.findMany.mock.calls[0][0];
    expect(firstPageArgs.orderBy).toEqual([{ sentAt: 'asc' }, { id: 'asc' }]);

    const secondPageArgs = db.appointmentReminder.findMany.mock.calls[1][0];
    expect(secondPageArgs.where.AND[1].OR).toContainEqual({
      sentAt: old2.sentAt,
      id: { gt: 'r-old-2' },
    });
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledWith({
      where: { id: 'r-new', status: 'SENT' },
      data: {
        status: 'DELIVERED',
        deliveredAt,
        lastError: null,
      },
    });
  });

  it('wraps to the oldest page on the run after the cursor reaches the end', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const reminder = smsReminder(
      'r-only',
      '2031-04-15T08:00:00.000Z',
      'provider-1',
    );
    let call = 0;

    db.appointmentReminder.findMany.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve([reminder]);
      if (call === 2) return Promise.resolve([]);
      return Promise.resolve([reminder]);
    });
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 1 });
    smsSender.getDeliveryReceipt.mockResolvedValue({ status: 'UNKNOWN' });

    const first = await svc.reconcileDeliveryReceipts({ limit: 1 });
    const exhausted = await svc.reconcileDeliveryReceipts({ limit: 1 });
    const wrapped = await svc.reconcileDeliveryReceipts({ limit: 1 });

    expect(first.checked).toBe(1);
    expect(exhausted).toEqual({
      checked: 0,
      delivered: 0,
      failed: 0,
      pending: 0,
    });
    expect(wrapped.checked).toBe(1);

    expect(
      db.appointmentReminder.findMany.mock.calls[1][0].where.AND,
    ).toBeDefined();
    expect(
      db.appointmentReminder.findMany.mock.calls[2][0].where.AND,
    ).toBeUndefined();
  });

  it('starts from the top on every run when the whole backlog fits in one page', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const reminder = smsReminder(
      'r-only',
      '2031-04-15T08:00:00.000Z',
      'provider-1',
    );

    db.appointmentReminder.findMany.mockResolvedValue([reminder]);
    smsSender.getDeliveryReceipt.mockResolvedValue({ status: 'UNKNOWN' });

    const first = await svc.reconcileDeliveryReceipts();
    const second = await svc.reconcileDeliveryReceipts();

    expect(first.checked).toBe(1);
    expect(second.checked).toBe(1);
    expect(
      db.appointmentReminder.findMany.mock.calls[1][0].where.AND,
    ).toBeUndefined();
  });
});
