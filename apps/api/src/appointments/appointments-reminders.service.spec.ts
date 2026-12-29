import { AppointmentsRemindersService } from './appointments-reminders.service';
import { AppointmentsEmailService } from './appointments-email.service';

function makeDb(overrides: Partial<Record<string, jest.Mock>> = {}) {
  const created: any[] = [];
  const db: any = {
    appointment: {
      findUnique: jest.fn(),
    },
    appointmentSettings: { findFirst: jest.fn() },
    appointmentReminderConfig: { findMany: jest.fn() },
    appointmentReminder: {
      findUnique: jest.fn(),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `r-${created.length + 1}`, ...data };
        created.push(row);
        return row;
      }),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
    smsTemplate: { findUnique: jest.fn().mockResolvedValue(null) },
    smsMessage: { create: jest.fn() },
    ...overrides,
  };
  return { db, created };
}

const smsSender = { sendText: jest.fn() } as any;
const emailService = { queue: jest.fn(), sendById: jest.fn() } as any;

describe('AppointmentsRemindersService.scheduleForAppointment', () => {
  it('schedules only a confirmation for a same-day appointment', async () => {
    const { db, created } = makeDb();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const startTime = new Date(Date.now() + 60 * 60_000); // ۱ ساعت بعد
    db.appointment.findUnique.mockResolvedValue({
      id: 'a1',
      startTime,
      typeId: 't1',
      type: { id: 't1' },
      guests: [{ name: 'مهمان', phone: '09121112233', email: null }],
    });
    db.appointmentSettings.findFirst.mockResolvedValue({
      defaultReminderHoursBefore: 24,
    });
    db.appointmentReminderConfig.findMany.mockResolvedValue([{ channel: 'SMS' }]);
    db.appointmentReminder.findUnique.mockResolvedValue(null);

    const count = await svc.scheduleForAppointment('a1', {
      version: 1,
      channels: ['SMS'],
    });

    expect(count).toBe(1);
    expect(created[0].purpose).toBe('CONFIRMATION');
    expect(created[0].dedupeKey).toContain('v1');
  });

  it('schedules a reminder 24h before for a future appointment', async () => {
    const { db, created } = makeDb();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const startTime = new Date(Date.now() + 48 * 3600_000);
    db.appointment.findUnique.mockResolvedValue({
      id: 'a2',
      startTime,
      typeId: 't1',
      type: { id: 't1' },
      guests: [{ name: 'مهمان', phone: '09121112233', email: null }],
    });
    db.appointmentSettings.findFirst.mockResolvedValue({
      defaultReminderHoursBefore: 24,
    });
    db.appointmentReminderConfig.findMany.mockResolvedValue([{ channel: 'SMS' }]);
    db.appointmentReminder.findUnique.mockResolvedValue(null);

    await svc.scheduleForAppointment('a2', { version: 1, channels: ['SMS'] });

    expect(created[0].purpose).toBe('REMINDER');
    expect(created[0].scheduledFor.getTime()).toBe(
      startTime.getTime() - 24 * 3600_000,
    );
  });

  it('does not duplicate a reminder for the same version (dedupe key)', async () => {
    const { db, created } = makeDb();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const startTime = new Date(Date.now() + 48 * 3600_000);
    db.appointment.findUnique.mockResolvedValue({
      id: 'a3',
      startTime,
      typeId: 't1',
      type: { id: 't1' },
      guests: [{ name: 'مهمان', phone: '09121112233', email: null }],
    });
    db.appointmentSettings.findFirst.mockResolvedValue({
      defaultReminderHoursBefore: 24,
    });
    db.appointmentReminderConfig.findMany.mockResolvedValue([{ channel: 'SMS' }]);
    // اولین فراخوانی: وجود ندارد؛ دومین: وجود دارد.
    db.appointmentReminder.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing' });

    await svc.scheduleForAppointment('a3', { version: 1, channels: ['SMS'] });
    const second = await svc.scheduleForAppointment('a3', {
      version: 1,
      channels: ['SMS'],
    });

    expect(second).toBe(0);
    expect(created).toHaveLength(1);
  });

  it('schedules BOTH confirmation and future reminder when sendConfirmation is true on a +48h appointment', async () => {
    const { db, created } = makeDb();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const startTime = new Date(Date.now() + 48 * 3600_000);
    db.appointment.findUnique.mockResolvedValue({
      id: 'a4',
      startTime,
      typeId: 't1',
      type: { id: 't1' },
      guests: [{ name: 'مهمان', phone: '09121112233', email: null }],
    });
    db.appointmentSettings.findFirst.mockResolvedValue({
      defaultReminderHoursBefore: 24,
      sameDayOnlyConfirmation: true,
    });
    db.appointmentReminder.findUnique.mockResolvedValue(null);

    const count = await svc.scheduleForAppointment('a4', {
      version: 1,
      channels: ['SMS'],
      sendConfirmation: true,
      hoursBefore: 24,
    });

    expect(count).toBe(2);
    expect(created.map((r) => r.purpose)).toEqual(['CONFIRMATION', 'REMINDER']);
    expect(created[1].scheduledFor.getTime()).toBe(
      startTime.getTime() - 24 * 3600_000,
    );
  });

  it('schedules 0 reminders when channels is explicitly empty []', async () => {
    const { db, created } = makeDb();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const startTime = new Date(Date.now() + 48 * 3600_000);
    db.appointment.findUnique.mockResolvedValue({
      id: 'a5',
      startTime,
      typeId: 't1',
      type: { id: 't1' },
      guests: [{ name: 'مهمان', phone: '09121112233', email: null }],
    });
    db.appointmentSettings.findFirst.mockResolvedValue({
      defaultReminderHoursBefore: 24,
    });
    db.appointmentReminderConfig.findMany.mockResolvedValue([{ channel: 'SMS' }]);

    const count = await svc.scheduleForAppointment('a5', {
      version: 1,
      channels: [],
      sendConfirmation: true,
    });

    expect(count).toBe(0);
    expect(created).toHaveLength(0);
  });
});

describe('AppointmentsRemindersService.dispatchDue & cleanup', () => {
  it.each([
    ['CANCELLED', 'CANCELLED', 1],
    ['REMINDER', 'CANCELLED', 0],
    ['CANCELLED', 'SCHEDULED', 0],
  ])('dispatches %s for %s only when appropriate', async (purpose, status, sent) => {
    const db = makeDispatchDb([{
      id: 'r', purpose, channel: 'SMS', status: 'QUEUED', attemptCount: 0,
      appointment: {
        id: 'a', title: 'visit', status, timezone: 'Asia/Tehran',
        startTime: new Date(Date.now() + 3600000), endTime: new Date(Date.now() + 7200000),
        guests: [], customer: { firstName: 'Test', phones: [{ phone: '09123334455', isPrimary: true }] },
      },
    }]);
    const sendText = jest.fn().mockResolvedValue({ ok: true, provider: 'console', providerId: '1' });
    const svc = new AppointmentsRemindersService(db, { sendText } as any, emailService);
    await svc.dispatchDue();
    expect(sendText).toHaveBeenCalledTimes(sent);
  });

  function makeDispatchDb(dueRows: any[]) {
    return {
      appointmentReminder: {
        findMany: jest.fn().mockResolvedValue(dueRows),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      smsTemplate: { findUnique: jest.fn().mockResolvedValue(null) },
      smsMessage: {
        create: jest.fn(async ({ data }: any) => ({ id: 'sms-row-1', ...data })),
      },
    } as any;
  }

  it('retries transient SMS failure exactly 3 times (attempt 1 -> 2 -> 3) then marks FAILED', async () => {
    const futureStart = new Date(Date.now() + 3600_000);
    const futureEnd = new Date(Date.now() + 7200_000);
    const reminder = {
      id: 'rem-retry',
      channel: 'SMS',
      purpose: 'REMINDER',
      status: 'QUEUED',
      attemptCount: 0,
      appointment: {
        id: 'appt-1',
        title: 'بازدید',
        status: 'SCHEDULED',
        timezone: 'Asia/Tehran',
        startTime: futureStart,
        endTime: futureEnd,
        guests: [{ name: 'احمدی', phone: '09121112233', email: null }],
        customer: null,
        crmLead: null,
      },
    };
    const db = makeDispatchDb([reminder]);
    const smsMock = {
      sendText: jest
        .fn()
        .mockResolvedValue({ ok: false, provider: 'kavenegar', detail: 'TIMEOUT' }),
    } as any;
    const svc = new AppointmentsRemindersService(db, smsMock, emailService);

    // Attempt 1
    await svc.dispatchDue();
    expect(db.appointmentReminder.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'rem-retry' },
        data: expect.objectContaining({
          attemptCount: 1,
          status: 'QUEUED',
        }),
      }),
    );

    // Attempt 2
    reminder.attemptCount = 1;
    await svc.dispatchDue();
    expect(db.appointmentReminder.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'rem-retry' },
        data: expect.objectContaining({
          attemptCount: 2,
          status: 'QUEUED',
        }),
      }),
    );

    // Attempt 3 -> terminal FAILED
    reminder.attemptCount = 2;
    await svc.dispatchDue();
    expect(db.appointmentReminder.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'rem-retry' },
        data: expect.objectContaining({
          attemptCount: 3,
          status: 'FAILED',
        }),
      }),
    );
  });

  it('marks permanent NO_MOBILE failure as FAILED immediately without retry loop', async () => {
    const reminder = {
      id: 'rem-nomobile',
      channel: 'SMS',
      purpose: 'CONFIRMATION',
      status: 'QUEUED',
      attemptCount: 0,
      appointment: {
        id: 'appt-2',
        title: 'تست',
        status: 'SCHEDULED',
        timezone: 'Asia/Tehran',
        startTime: new Date(Date.now() + 3600_000),
        endTime: new Date(Date.now() + 7200_000),
        guests: [],
        customer: { firstName: 'مشتری', phones: [], smsOptOut: false },
        crmLead: null,
      },
    };
    const db = makeDispatchDb([reminder]);
    const smsMock = { sendText: jest.fn() } as any;
    const svc = new AppointmentsRemindersService(db, smsMock, emailService);

    const res = await svc.dispatchDue();
    expect(res).toEqual({ sent: 0, failed: 1 });
    expect(smsMock.sendText).not.toHaveBeenCalled();
    expect(db.appointmentReminder.update).toHaveBeenCalledWith({
      where: { id: 'rem-nomobile' },
      data: expect.objectContaining({
        status: 'FAILED',
        attemptCount: 1,
        lastError: 'NO_MOBILE',
      }),
    });
  });

  it('resolves phone from customer.phones or crmLead.contactPhone and respects smsOptOut', async () => {
    const reminderFromCustomer = {
      id: 'rem-cust',
      channel: 'SMS',
      purpose: 'CONFIRMATION',
      status: 'QUEUED',
      attemptCount: 0,
      appointment: {
        id: 'appt-3',
        title: 'اندازه‌گیری',
        status: 'SCHEDULED',
        timezone: 'Asia/Tehran',
        startTime: new Date(Date.now() + 3600_000),
        endTime: new Date(Date.now() + 7200_000),
        guests: [],
        customer: {
          firstName: 'رضایی',
          smsOptOut: false,
          phones: [{ phone: '09123334455', isPrimary: true }],
        },
        crmLead: null,
      },
    };
    const db = makeDispatchDb([reminderFromCustomer]);
    const smsMock = {
      sendText: jest
        .fn()
        .mockResolvedValue({ ok: true, provider: 'console', providerId: 'p1' }),
    } as any;
    const svc = new AppointmentsRemindersService(db, smsMock, emailService);

    const res = await svc.dispatchDue();
    expect(res).toEqual({ sent: 1, failed: 0 });
    expect(smsMock.sendText).toHaveBeenCalledWith('09123334455', expect.any(String));

    // Opt-out must block SMS permanently
    reminderFromCustomer.appointment.customer.smsOptOut = true;
    smsMock.sendText.mockClear();
    await svc.dispatchDue();
    expect(smsMock.sendText).not.toHaveBeenCalled();
    expect(db.appointmentReminder.update).toHaveBeenLastCalledWith({
      where: { id: 'rem-cust' },
      data: expect.objectContaining({
        status: 'FAILED',
        lastError: 'CUSTOMER_SMS_OPT_OUT',
      }),
    });
  });

  it('cancels queued reminders for past or completed appointments without sending', async () => {
    const pastReminder = {
      id: 'rem-past',
      channel: 'SMS',
      purpose: 'REMINDER',
      status: 'QUEUED',
      attemptCount: 0,
      appointment: {
        id: 'appt-past',
        title: 'قرار گذشته',
        status: 'SCHEDULED',
        timezone: 'Asia/Tehran',
        startTime: new Date(Date.now() - 7200_000),
        endTime: new Date(Date.now() - 3600_000),
        guests: [{ name: 'رضایی', phone: '09123334455' }],
      },
    };
    const db = makeDispatchDb([pastReminder]);
    const smsMock = { sendText: jest.fn() } as any;
    const svc = new AppointmentsRemindersService(db, smsMock, emailService);

    const res = await svc.dispatchDue();
    expect(res).toEqual({ sent: 0, failed: 0 });
    expect(smsMock.sendText).not.toHaveBeenCalled();
    expect(db.appointmentReminder.update).toHaveBeenCalledWith({
      where: { id: 'rem-past' },
      data: { status: 'CANCELLED', lastError: 'APPOINTMENT_PAST_OR_CLOSED' },
    });
  });

  it('settles legacy stuck QUEUED reminders on startup cleanup', async () => {
    const db = makeDispatchDb([]);
    db.appointmentReminder.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 4 });
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);

    const res = await svc.settleStaleQueuedReminders(new Date('2026-12-12T15:00:00Z'));
    expect(res).toEqual({ expired: 1, legacyPermanent: 4 });
    expect(db.appointmentReminder.updateMany).toHaveBeenCalledTimes(2);
  });
});

it('only includes links scoped to the message recipient', async () => {
  const previous = process.env.WEB_PUBLIC_URL;
  process.env.WEB_PUBLIC_URL = 'https://example.test';
  try {
    const { db } = makeDb();
    const svc = new AppointmentsRemindersService(db, smsSender, emailService);
    const body = await (svc as any).renderBody({ purpose: 'REMINDER', appointment: {
      title: 'Visit', startTime: new Date(), timezone: 'Asia/Tehran',
      guests: [{ id: 'a', phone: '09123334455' }, { id: 'b' }],
      bookingLinks: [
        { guestId: 'a', purpose: 'CONFIRM', token: 'allowed' },
        { guestId: 'b', purpose: 'CANCEL', token: 'private' },
        { guestId: null, purpose: 'RESCHEDULE', token: 'unscoped' },
      ],
    } }, 'SMS');
    expect(body).toContain('/book/allowed');
    expect(body).not.toMatch(/private|unscoped/);
  } finally {
    if (previous === undefined) delete process.env.WEB_PUBLIC_URL;
    else process.env.WEB_PUBLIC_URL = previous;
  }
});
