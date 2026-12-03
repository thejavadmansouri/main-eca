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
});
