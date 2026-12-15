import { BadRequestException, ConflictException, ValidationPipe } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { UpdateAppointmentDto } from './dto/appointments.dto';

describe('UpdateAppointmentDto & AppointmentsService.update', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  it('accepts full edit payload including nullable UUIDs, time, status, guests, resources, and channels', async () => {
    const payload = {
      typeId: '11111111-1111-4111-8111-111111111111',
      title: 'بازدید ویرایش‌شده',
      customerId: null,
      crmLeadId: '22222222-2222-4222-8222-222222222222',
      responsibleUserId: null,
      address: 'تهران، زعفرانیه',
      privateNote: 'یادداشت',
      status: 'CONFIRMED',
      startTime: '2030-05-01T10:00:00.000Z',
      endTime: '2030-05-01T11:30:00.000Z',
      timezone: 'Asia/Tehran',
      resourceIds: ['33333333-3333-4333-8333-333333333333'],
      participants: [{ userId: '44444444-4444-4444-8444-444444444444' }],
      guests: [{ name: 'مهمان', phone: '09121112233' }],
      inviteChannels: ['SMS'],
      reminderHoursBefore: 24,
      sendConfirmation: true,
      version: 1,
    };

    const validated = await pipe.transform(payload, {
      type: 'body',
      metatype: UpdateAppointmentDto,
    });
    expect(validated).toMatchObject({
      title: 'بازدید ویرایش‌شده',
      customerId: null,
      crmLeadId: '22222222-2222-4222-8222-222222222222',
      status: 'CONFIRMED',
      version: 1,
    });
  });

  it('rejects unknown fields (forbidNonWhitelisted)', async () => {
    await expect(
      pipe.transform(
        { title: 'تست', version: 1, idempotencyKey: 'nope' },
        { type: 'body', metatype: UpdateAppointmentDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates time, resources, guests, history, and reschedules reminders atomically inside one transaction', async () => {
    const existing = {
      id: 'appt-1',
      typeId: 'type-1',
      title: 'قدیمی',
      status: 'SCHEDULED',
      startTime: new Date('2030-05-01T08:00:00.000Z'),
      endTime: new Date('2030-05-01T09:00:00.000Z'),
      version: 1,
      type: { id: 'type-1', bufferBeforeMinutes: 0, bufferAfterMinutes: 0 },
      resourceAssignments: [{ resourceId: 'res-1' }],
    };

    const tx: any = {
      appointment: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(existing)
          .mockResolvedValueOnce({ ...existing, title: 'جدید', version: 2 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      appointmentResource: {
        findMany: jest.fn().mockResolvedValue([{ id: 'res-1', isActive: true }]),
      },
      appointmentResourceAssignment: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      appointmentParticipant: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      appointmentGuest: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      appointmentHistory: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };

    const prisma: any = {
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const reminders: any = {
      cancelQueuedForAppointment: jest.fn().mockResolvedValue({ count: 1 }),
      scheduleForAppointment: jest.fn().mockResolvedValue(1),
    };

    const svc = new AppointmentsService(prisma, reminders);
    const updated = await svc.update(
      'appt-1',
      {
        title: 'جدید',
        startTime: '2030-05-02T10:00:00.000Z',
        endTime: '2030-05-02T11:00:00.000Z',
        resourceIds: ['res-1'],
        guests: [{ name: 'احمدی', phone: '09121112233' }],
        inviteChannels: ['SMS'],
        version: 1,
      },
      { id: 'user-1' },
    );

    expect(updated?.version).toBe(2);
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.appointment.updateMany).toHaveBeenCalledWith({
      where: { id: 'appt-1', version: 1 },
      data: expect.objectContaining({
        title: 'جدید',
        version: { increment: 1 },
      }),
    });
    expect(reminders.cancelQueuedForAppointment).toHaveBeenCalledWith('appt-1', tx);
    expect(reminders.scheduleForAppointment).toHaveBeenCalledWith(
      'appt-1',
      expect.objectContaining({ version: 2, purpose: 'RESCHEDULED' }),
      tx,
    );
  });

  it('throws ConflictException STALE_VERSION when version does not match', async () => {
    const existing = {
      id: 'appt-1',
      typeId: 'type-1',
      title: 'قدیمی',
      status: 'SCHEDULED',
      startTime: new Date('2030-05-01T08:00:00.000Z'),
      endTime: new Date('2030-05-01T09:00:00.000Z'),
      version: 2,
      type: { id: 'type-1', bufferBeforeMinutes: 0, bufferAfterMinutes: 0 },
      resourceAssignments: [],
    };
    const tx: any = {
      appointment: {
        findUnique: jest.fn().mockResolvedValueOnce(existing),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const prisma: any = {
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const reminders: any = {
      cancelQueuedForAppointment: jest.fn(),
      scheduleForAppointment: jest.fn(),
    };

    const svc = new AppointmentsService(prisma, reminders);
    await expect(
      svc.update('appt-1', { title: 'تغییر', version: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(reminders.cancelQueuedForAppointment).not.toHaveBeenCalled();
  });
});
