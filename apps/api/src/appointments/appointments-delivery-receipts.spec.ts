import { SmsSender } from '../sms/sms-sender';
import { AppointmentsRemindersService } from './appointments-reminders.service';
import { AppointmentsEmailService } from './appointments-email.service';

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

function smsReminder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r-sms',
    channel: 'SMS',
    status: 'SENT',
    sentAt: new Date('2031-04-15T08:00:00.000Z'),
    smsMessageId: 'sms-1',
    emailMessageId: null,
    smsMessage: { id: 'sms-1', providerId: 'provider-1' },
    emailMessage: null,
    ...overrides,
  };
}

function emailReminder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r-email',
    channel: 'EMAIL',
    status: 'SENT',
    sentAt: new Date('2031-04-15T08:00:00.000Z'),
    smsMessageId: null,
    emailMessageId: 'email-1',
    smsMessage: null,
    emailMessage: { id: 'email-1', providerMessageId: 'provider-email-1' },
    ...overrides,
  };
}

describe('AppointmentsRemindersService.reconcileDeliveryReceipts', () => {
  it('marks a sent SMS reminder delivered from the provider receipt without sending', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);
    const deliveredAt = new Date('2031-04-15T08:05:00.000Z');

    db.appointmentReminder.findMany.mockResolvedValue([smsReminder()]);
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 1 });
    smsSender.getDeliveryReceipt.mockResolvedValue({
      status: 'DELIVERED',
      deliveredAt,
    });

    const result = await svc.reconcileDeliveryReceipts();

    expect(result).toEqual({
      checked: 1,
      delivered: 1,
      failed: 0,
      pending: 0,
    });
    expect(smsSender.getDeliveryReceipt).toHaveBeenCalledWith('provider-1');
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledWith({
      where: { id: 'r-sms', status: 'SENT' },
      data: {
        status: 'DELIVERED',
        deliveredAt,
        lastError: null,
      },
    });
    expect(smsSender.sendText).not.toHaveBeenCalled();
    expect(emailService.sendById).not.toHaveBeenCalled();
  });

  it('is idempotent: a delivered reminder is not queried or updated again', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    db.appointmentReminder.findMany
      .mockResolvedValueOnce([smsReminder()])
      .mockResolvedValueOnce([]);
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 1 });
    smsSender.getDeliveryReceipt.mockResolvedValue({ status: 'DELIVERED' });

    const first = await svc.reconcileDeliveryReceipts();
    const second = await svc.reconcileDeliveryReceipts();

    expect(first.delivered).toBe(1);
    expect(second).toEqual({
      checked: 0,
      delivered: 0,
      failed: 0,
      pending: 0,
    });
    expect(smsSender.getDeliveryReceipt).toHaveBeenCalledTimes(1);
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledTimes(1);
  });

  it('does not resurrect a reminder that changed state before the conditional update', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    db.appointmentReminder.findMany.mockResolvedValue([smsReminder()]);
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 0 });
    smsSender.getDeliveryReceipt.mockResolvedValue({ status: 'DELIVERED' });

    const result = await svc.reconcileDeliveryReceipts();

    expect(result.delivered).toBe(0);
    expect(result.pending).toBe(1);
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'r-sms', status: 'SENT' },
      }),
    );
  });

  it('reconciles an email reminder only when the adapter has delivery evidence', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);
    const deliveredAt = new Date('2031-04-15T08:06:00.000Z');

    db.appointmentReminder.findMany.mockResolvedValue([emailReminder()]);
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 1 });
    emailService.getDeliveryReceipt.mockResolvedValue({
      status: 'DELIVERED',
      deliveredAt,
    });

    const result = await svc.reconcileDeliveryReceipts();

    expect(result.delivered).toBe(1);
    expect(emailService.getDeliveryReceipt).toHaveBeenCalledWith(
      'provider-email-1',
    );
    expect(emailService.sendById).not.toHaveBeenCalled();
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledWith({
      where: { id: 'r-email', status: 'SENT' },
      data: {
        status: 'DELIVERED',
        deliveredAt,
        lastError: null,
      },
    });
  });

  it('leaves the reminder sent while the provider has no delivery evidence', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    db.appointmentReminder.findMany.mockResolvedValue([emailReminder()]);
    emailService.getDeliveryReceipt.mockResolvedValue({ status: 'UNKNOWN' });

    const result = await svc.reconcileDeliveryReceipts();

    expect(result).toEqual({
      checked: 1,
      delivered: 0,
      failed: 0,
      pending: 1,
    });
    expect(db.appointmentReminder.updateMany).not.toHaveBeenCalled();
  });

  it('marks the reminder failed when the provider reports a delivery failure', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    db.appointmentReminder.findMany.mockResolvedValue([smsReminder()]);
    db.appointmentReminder.updateMany.mockResolvedValue({ count: 1 });
    smsSender.getDeliveryReceipt.mockResolvedValue({
      status: 'FAILED',
      detail: 'BLOCKED',
    });

    const result = await svc.reconcileDeliveryReceipts();

    expect(result.failed).toBe(1);
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledWith({
      where: { id: 'r-sms', status: 'SENT' },
      data: { status: 'FAILED', lastError: 'BLOCKED' },
    });
  });

  it('does not ask the adapter when the linked message has no provider id', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    db.appointmentReminder.findMany.mockResolvedValue([
      smsReminder({ smsMessage: { id: 'sms-1', providerId: null } }),
    ]);

    const result = await svc.reconcileDeliveryReceipts();

    expect(result.pending).toBe(1);
    expect(smsSender.getDeliveryReceipt).not.toHaveBeenCalled();
    expect(db.appointmentReminder.updateMany).not.toHaveBeenCalled();
  });
});

describe('AppointmentsRemindersService.markDelivered', () => {
  it('preserves the first delivery timestamp on repeated calls', async () => {
    const db = makeDb();
    const { smsSender, emailService } = makeAdapters();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);
    const existing = {
      id: 'r-delivered',
      status: 'DELIVERED',
      deliveredAt: new Date('2031-04-15T08:00:00.000Z'),
    };

    db.appointmentReminder.findUnique.mockResolvedValue(existing);

    const result = await svc.markDelivered(
      'r-delivered',
      new Date('2031-04-15T09:00:00.000Z'),
    );

    expect(result).toBe(existing);
    expect(db.appointmentReminder.update).not.toHaveBeenCalled();
  });
});

describe('SmsSender.getDeliveryReceipt safety', () => {
  it('does not touch the network in console mode', async () => {
    const previousProvider = process.env.SMS_PROVIDER;
    const previousKey = process.env.KAVENEGAR_API_KEY;
    const originalFetch = global.fetch;
    const fetchMock = jest.fn();
    process.env.SMS_PROVIDER = 'console';
    delete process.env.KAVENEGAR_API_KEY;
    global.fetch = fetchMock as any;

    try {
      const prisma = {
        smsConfig: { findFirst: jest.fn().mockResolvedValue(null) },
      } as any;
      const sender = new SmsSender(prisma);

      const receipt = await sender.getDeliveryReceipt('provider-1');

      expect(receipt).toMatchObject({
        status: 'UNKNOWN',
        provider: 'console',
        detail: 'CONSOLE',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
      if (previousProvider === undefined) delete process.env.SMS_PROVIDER;
      else process.env.SMS_PROVIDER = previousProvider;
      if (previousKey === undefined) delete process.env.KAVENEGAR_API_KEY;
      else process.env.KAVENEGAR_API_KEY = previousKey;
    }
  });

  it('marks queued email as FAILED instead of console SENT when SMTP is inactive or unconfigured', async () => {
    const prisma: any = {
      emailConfig: {
        findFirst: jest.fn().mockResolvedValue({
          host: '',
          port: 587,
          username: '',
          password: '',
          fromAddress: '',
          fromName: '',
          secure: false,
          isActive: false,
        }),
      },
      emailMessage: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'em-1',
          toAddress: 'test@example.com',
          subject: 'یادآوری',
          body: 'متن',
          html: false,
          attemptCount: 0,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const emailSvc = new AppointmentsEmailService(prisma);
    const res = await emailSvc.sendById('em-1');
    expect(res.ok).toBe(false);
    expect(res.detail).toContain('پیکربندی');
    expect(prisma.emailMessage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'em-1' },
        data: expect.objectContaining({
          status: 'FAILED',
          error: 'سرور ایمیل (SMTP) پیکربندی یا فعال نشده است',
        }),
      }),
    );
  });
});
