import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { ExecutionContext } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service';
import { AppointmentsService } from '../../src/appointments/appointments.service';
import { AppointmentsRemindersService } from '../../src/appointments/appointments-reminders.service';
import { AppointmentsEmailService } from '../../src/appointments/appointments-email.service';
import { AppointmentsController } from '../../src/appointments/appointments.controller';
import { SmsSender } from '../../src/sms/sms-sender';
import {
  LicensedModuleGuard,
  routeModules,
} from '../../src/auth/licensed-module.guard';

const DB_NAME = new URL(process.env.DATABASE_URL as string).pathname;
if (!DB_NAME.endsWith('_appt_qa')) {
  throw new Error(
    'REFUSING: appointments integration test requires an *_appt_qa database',
  );
}

const BASE = Date.UTC(2031, 3, 15);
const at = (hour: number, minute = 0, day = 0) =>
  new Date(
    BASE + day * 86_400_000 + hour * 3_600_000 + minute * 60_000,
  ).toISOString();
const dt = (hour: number, minute = 0, day = 0) =>
  new Date(at(hour, minute, day));

let prisma: PrismaService;
let service: AppointmentsService;
let controller: AppointmentsController;
let counter = 0;
const uniq = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

async function expectRejects(
  promise: Promise<unknown>,
  ctor: any,
  status?: number,
) {
  let error: any;
  let resolved = false;
  try {
    await promise;
    resolved = true;
  } catch (e) {
    error = e;
  }
  if (resolved) {
    throw new Error(
      `expected ${ctor?.name ?? 'an error'} but the promise resolved`,
    );
  }
  expect(error).toBeInstanceOf(ctor);
  if (status !== undefined) expect(error.getStatus()).toBe(status);
  return error;
}

async function truncateAppointmentsDb() {
  const rows = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  if (!rows.length) return;
  const list = rows.map((r) => `"${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`,
  );
}

async function mkType(overrides: Record<string, unknown> = {}) {
  return prisma.appointmentType.create({
    data: {
      code: uniq('TYPE').toUpperCase(),
      title: 'نوع آزمون',
      durationMinutes: 60,
      ...overrides,
    },
  });
}

async function mkResource(overrides: Record<string, unknown> = {}) {
  return prisma.appointmentResource.create({
    data: { name: uniq('منبع'), kind: 'SHOWROOM', ...overrides } as any,
  });
}

async function mkUser(
  role: 'ADMIN' | 'MANAGER' | 'STAFF' = 'STAFF',
  permissions: string[] = [],
) {
  return prisma.user.create({
    data: {
      username: uniq('user'),
      password: 'x',
      fullName: 'کاربر آزمون',
      role: role as any,
      permissions,
    },
  });
}

async function mkCustomer() {
  return prisma.customer.create({
    data: { firstName: 'مشتری', lastName: uniq('آزمون') },
  });
}

async function mkLead(customerId?: string) {
  return prisma.crmLead.create({
    data: {
      title: uniq('فرصت'),
      contactName: 'تماس',
      contactPhone: '09120000000',
      customerId: customerId ?? null,
    },
  });
}

async function dbAppointment(
  typeId: string,
  startHour: number,
  endHour: number,
  overrides: Record<string, unknown> = {},
) {
  return prisma.appointment.create({
    data: {
      typeId,
      title: 'قرار آزمون',
      startTime: dt(startHour),
      endTime: dt(endHour),
      ...overrides,
    } as any,
  });
}

async function assignResource(appointmentId: string, resourceId: string) {
  return prisma.appointmentResourceAssignment.create({
    data: { appointmentId, resourceId },
  });
}

async function findConflicts(
  resourceIds: string[],
  start: Date,
  end: Date,
  bufferBefore = 0,
  bufferAfter = 0,
) {
  return (service as any).findConflicts(prisma, {
    start,
    end,
    resourceIds,
    bufferBefore,
    bufferAfter,
  });
}

function contextFor(
  controllerName: string,
  route: string,
  method = 'GET',
  id = 'installation',
) {
  class Controller {}
  function handler() {}
  Reflect.defineMetadata(PATH_METADATA, controllerName, Controller);
  Reflect.defineMetadata(PATH_METADATA, route, handler);
  return {
    getClass: () => Controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ method, params: { id } }) }),
  } as unknown as ExecutionContext;
}

beforeAll(async () => {
  prisma = new PrismaService();
  await prisma.$connect();
  await truncateAppointmentsDb();

  const email = new AppointmentsEmailService(prisma);
  const reminders = new AppointmentsRemindersService(
    prisma,
    new SmsSender(prisma),
    email,
  );
  service = new AppointmentsService(prisma, reminders);
  controller = new AppointmentsController(service, {} as any, email);

  await service.ensureDefaults();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('appointments: shared-resource booking', () => {
  it('books a shared resource and rejects an overlapping booking', async () => {
    const type = await mkType();
    const resource = await mkResource();

    const first = await service.create({
      typeId: type.id,
      title: 'رزرو اول',
      startTime: at(9),
      endTime: at(10),
      resourceIds: [resource.id],
    });
    expect(first.id).toBeTruthy();

    const error = await expectRejects(
      service.create({
        typeId: type.id,
        title: 'رزرو دوم',
        startTime: at(9, 30),
        endTime: at(10, 30),
        resourceIds: [resource.id],
      }),
      ConflictException,
      409,
    );
    expect(error.getResponse()).toMatchObject({ error: 'RESOURCE_CONFLICT' });
  });

  it('lets exactly one of two simultaneous sellers win the same resource', async () => {
    const type = await mkType();
    const resource = await mkResource();

    const results = await Promise.allSettled([
      service.create({
        typeId: type.id,
        title: 'فروشنده ۱',
        startTime: at(11),
        endTime: at(12),
        resourceIds: [resource.id],
      }),
      service.create({
        typeId: type.id,
        title: 'فروشنده ۲',
        startTime: at(11),
        endTime: at(12),
        resourceIds: [resource.id],
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
  });

  it('refuses to book an inactive resource', async () => {
    const type = await mkType();
    const resource = await mkResource({ isActive: false });

    await expectRejects(
      service.create({
        typeId: type.id,
        title: 'منبع غیرفعال',
        startTime: at(13),
        endTime: at(14),
        resourceIds: [resource.id],
      }),
      BadRequestException,
      400,
    );
  });
});

describe('appointments: half-open intervals and buffers', () => {
  it('treats end == start as non-overlapping', async () => {
    const type = await mkType();
    const resource = await mkResource();
    const existing = await dbAppointment(type.id, 9, 10);
    await assignResource(existing.id, resource.id);

    expect(await findConflicts([resource.id], dt(10), dt(11))).toHaveLength(0);
    expect(
      await findConflicts([resource.id], dt(9, 30), dt(10, 30)),
    ).toHaveLength(1);
  });

  it('honours the existing appointment buffer after its end time', async () => {
    const type = await mkType({ bufferAfterMinutes: 30 });
    const resource = await mkResource();
    const existing = await dbAppointment(type.id, 9, 10);
    await assignResource(existing.id, resource.id);

    const conflicts = await findConflicts(
      [resource.id],
      dt(10, 15),
      dt(11, 15),
    );
    expect(conflicts).toHaveLength(1);
  });

  it('honours the new appointment buffer before its start time', async () => {
    const type = await mkType();
    const resource = await mkResource();
    const existing = await dbAppointment(type.id, 9, 10);
    await assignResource(existing.id, resource.id);

    const conflicts = await findConflicts(
      [resource.id],
      dt(8, 45),
      dt(9, 45),
      0,
      30,
    );
    expect(conflicts).toHaveLength(1);
  });

  it('lets a cancelled appointment free the resource', async () => {
    const type = await mkType();
    const resource = await mkResource();
    const existing = await dbAppointment(type.id, 9, 10, {
      status: 'CANCELLED',
    });
    await assignResource(existing.id, resource.id);

    expect(
      await findConflicts([resource.id], dt(9, 30), dt(10, 30)),
    ).toHaveLength(0);
  });
});

describe('appointments: visibility scope', () => {
  it('lists only the staff member’s own and participating appointments', async () => {
    const type = await mkType();
    const me = await mkUser('STAFF', ['appointments:view']);
    const other = await mkUser('STAFF', ['appointments:view']);

    const own = await dbAppointment(type.id, 9, 10, {
      responsibleUserId: me.id,
    });
    const participating = await dbAppointment(type.id, 10, 11, {
      responsibleUserId: other.id,
    });
    await prisma.appointmentParticipant.create({
      data: { appointmentId: participating.id, userId: me.id },
    });
    const unrelated = await dbAppointment(type.id, 11, 12, {
      responsibleUserId: other.id,
    });

    const list = await service.list(
      {},
      { id: me.id, role: 'STAFF', permissions: ['appointments:view'] },
    );
    const ids = list.map((a) => a.id);
    expect(ids).toContain(own.id);
    expect(ids).toContain(participating.id);
    expect(ids).not.toContain(unrelated.id);
  });

  it('does not expose another staff member’s appointment by id', async () => {
    const type = await mkType();
    const me = await mkUser('STAFF', ['appointments:view']);
    const other = await mkUser('STAFF', ['appointments:view']);
    const unrelated = await dbAppointment(type.id, 9, 10, {
      responsibleUserId: other.id,
      privateNote: 'یادداشت خصوصی',
    });
    const request = {
      user: { id: me.id, role: 'STAFF', permissions: ['appointments:view'] },
    };

    await expectRejects(
      (controller.getById as any)(unrelated.id, request),
      ForbiddenException,
      403,
    );
  });

  it('does not expose another staff member’s appointment history', async () => {
    const type = await mkType();
    const me = await mkUser('STAFF', ['appointments:view']);
    const other = await mkUser('STAFF', ['appointments:view']);
    const unrelated = await dbAppointment(type.id, 9, 10, {
      responsibleUserId: other.id,
    });
    const request = {
      user: { id: me.id, role: 'STAFF', permissions: ['appointments:view'] },
    };

    await expectRejects(
      (controller.history as any)(unrelated.id, request),
      ForbiddenException,
      403,
    );
  });
});

describe('appointments: CRM and licence', () => {
  it('links a customer and a CRM lead without requiring CRM-only fields', async () => {
    const type = await mkType();
    const customer = await mkCustomer();
    const lead = await mkLead(customer.id);

    const created = await service.create({
      typeId: type.id,
      title: 'جلسه با مشتری',
      startTime: at(9),
      endTime: at(10),
      customerId: customer.id,
      crmLeadId: lead.id,
    });

    const loaded = await service.getById(created.id);
    expect(loaded.customer?.id).toBe(customer.id);
    expect(loaded.crmLead?.id).toBe(lead.id);
  });

  it('allows an appointments-only installation and denies CRM without its module', async () => {
    const previous = process.env.KARDO_LICENSE_COMPANY_ID;
    process.env.KARDO_LICENSE_COMPANY_ID = 'installation';
    try {
      expect(routeModules('appointments', '')).toEqual(['appointments']);
      expect(routeModules('crm', '')).toEqual(['crm']);

      const guard = new LicensedModuleGuard({
        activeModules: async () => ({ modules: ['appointments'] }),
      } as any);

      await expect(
        guard.canActivate(contextFor('appointments', '')),
      ).resolves.toBe(true);
      await expect(
        guard.canActivate(contextFor('crm', '')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    } finally {
      if (previous === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
      else process.env.KARDO_LICENSE_COMPANY_ID = previous;
    }
  });
});

describe('appointments: public links', () => {
  it('shows only free slots and no other appointment details', async () => {
    const type = await mkType();
    const resource = await mkResource();
    const context = await dbAppointment(type.id, 20, 21);
    await assignResource(context.id, resource.id);
    const link = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
    });

    const result = await service.publicAvailability(link.token, at(9), at(11));
    expect(Object.keys(result)).toEqual(['free']);
    expect(JSON.stringify(result)).not.toContain('privateNote');
  });

  it('does not offer slots outside the configured working hours', async () => {
    const type = await mkType();
    const context = await dbAppointment(type.id, 20, 21);
    const link = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
    });

    const result = await service.publicAvailability(
      link.token,
      at(0),
      at(2),
    );
    expect(result.free).toHaveLength(0);
    // A full working day plus two early hours, expressed in UTC (Tehran +03:30).
    const day = await service.publicAvailability(link.token, at(0), at(2, 0, 1));
    expect(day.free.length).toBeGreaterThan(0);
    for (const slot of day.free) {
      expect(Date.parse(slot.startTime)).toBeGreaterThanOrEqual(Date.parse(at(4, 30)));
      expect(Date.parse(slot.endTime)).toBeLessThanOrEqual(Date.parse(at(14, 30)));
    }
  });

  it('does not offer a slot that falls inside an existing booking buffer', async () => {
    const type = await mkType({ bufferAfterMinutes: 30 });
    const resource = await mkResource();
    const context = await dbAppointment(type.id, 20, 21);
    await assignResource(context.id, resource.id);
    const existing = await dbAppointment(type.id, 9, 10);
    await assignResource(existing.id, resource.id);
    const link = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
    });

    const result = await service.publicAvailability(link.token, at(10), at(11));
    expect(result.free.map((f) => f.startTime)).not.toContain(at(10));
  });

  it('runs the same conflict control for public booking', async () => {
    const type = await mkType();
    const resource = await mkResource();
    const context = await dbAppointment(type.id, 20, 21);
    await assignResource(context.id, resource.id);
    const link = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
    });

    const booked = await service.publicBook(link.token, {
      startTime: at(9),
      endTime: at(10),
      name: 'مهمان اول',
    });
    expect(booked.id).toBeTruthy();

    await expectRejects(
      service.publicBook(link.token, {
        startTime: at(9, 30),
        endTime: at(10, 30),
        name: 'مهمان دوم',
      }),
      ConflictException,
      409,
    );
  });

  it('rejects a public booking in the past', async () => {
    const type = await mkType();
    const context = await dbAppointment(type.id, 20, 21);
    const link = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
    });

    await expectRejects(
      service.publicBook(link.token, {
        startTime: '2020-01-01T09:00:00.000Z',
        endTime: '2020-01-01T10:00:00.000Z',
        name: 'مهمان گذشته',
      }),
      BadRequestException,
      400,
    );
  });

  it('does not let a guest act outside the invitation', async () => {
    const type = await mkType();
    const first = await dbAppointment(type.id, 9, 10);
    const second = await dbAppointment(type.id, 10, 11);
    const guestOfSecond = await prisma.appointmentGuest.create({
      data: { appointmentId: second.id, name: 'مهمان دوم' },
    });

    const link = await service.createBookingLink({
      appointmentId: first.id,
      guestId: guestOfSecond.id,
      purpose: 'CONFIRM',
    });

    await expectRejects(
      service.publicRespond(link.token, 'ACCEPTED'),
      BadRequestException,
      400,
    );
  });

  it('does not expose co-guest names through a guest-scoped confirm link', async () => {
    const type = await mkType();
    const appointment = await dbAppointment(type.id, 9, 10);
    const alice = await prisma.appointmentGuest.create({
      data: { appointmentId: appointment.id, name: 'Alice' },
    });
    await prisma.appointmentGuest.create({
      data: { appointmentId: appointment.id, name: 'Bob' },
    });

    const link = await service.createBookingLink({
      appointmentId: appointment.id,
      guestId: alice.id,
      purpose: 'CONFIRM',
    });
    const resolved = await service.resolveBookingLink(link.token);
    expect(resolved.appointment?.guests?.map((g: any) => g.name)).toEqual([
      'Alice',
    ]);
  });

  it('rejects a reschedule of a cancelled appointment', async () => {
    const type = await mkType();
    const appointment = await dbAppointment(type.id, 9, 10, {
      status: 'CANCELLED',
    });
    const guest = await prisma.appointmentGuest.create({
      data: { appointmentId: appointment.id, name: 'مهمان' },
    });
    const link = await service.createBookingLink({
      appointmentId: appointment.id,
      guestId: guest.id,
      purpose: 'RESCHEDULE',
    });

    await expectRejects(
      service.publicReschedule(link.token, {
        startTime: at(11),
        endTime: at(12),
      }),
      BadRequestException,
      400,
    );
  });

  it('rejects revoked and expired links without changing anything', async () => {
    const type = await mkType();
    const context = await dbAppointment(type.id, 20, 21);
    const revoked = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
    });
    await service.revokeBookingLink(revoked.id);
    await expectRejects(
      service.resolveBookingLink(revoked.token),
      NotFoundException,
      404,
    );

    const expired = await service.createBookingLink({
      appointmentId: context.id,
      purpose: 'BOOK',
      expiresAt: '2020-01-01T00:00:00.000Z',
    });
    await expectRejects(
      service.resolveBookingLink(expired.token),
      BadRequestException,
      400,
    );
  });
});

describe('appointments: duplicate invites and reminders', () => {
  it('returns the same appointment for the same idempotency key and queues one reminder per channel', async () => {
    const type = await mkType();
    const key = uniq('idem');
    const dto = {
      typeId: type.id,
      title: 'ثبت تکراری',
      startTime: at(9, 0, 2),
      endTime: at(10, 0, 2),
      idempotencyKey: key,
      inviteChannels: ['SMS', 'EMAIL'],
    };

    const first = await service.create(dto as any);
    const second = await service.create(dto as any);
    expect(second.id).toBe(first.id);

    const reminders = await prisma.appointmentReminder.findMany({
      where: { appointmentId: first.id },
    });
    expect(reminders).toHaveLength(2);
    expect(new Set(reminders.map((r) => r.channel))).toEqual(
      new Set(['SMS', 'EMAIL']),
    );
  });

  it('does not duplicate a reminder when the same channel appears twice', async () => {
    const type = await mkType();
    const created = await service.create({
      typeId: type.id,
      title: 'کانال تکراری',
      startTime: at(11, 0, 2),
      endTime: at(12, 0, 2),
      inviteChannels: ['SMS', 'SMS'],
    } as any);

    const reminders = await prisma.appointmentReminder.findMany({
      where: { appointmentId: created.id },
    });
    expect(reminders).toHaveLength(1);
  });

  it('cancels the old reminder version after a reschedule and queues the new version once', async () => {
    const type = await mkType();
    const created = await service.create({
      typeId: type.id,
      title: 'تغییر زمان',
      startTime: at(13, 0, 2),
      endTime: at(14, 0, 2),
      inviteChannels: ['SMS'],
    } as any);

    await service.reschedule(created.id, {
      startTime: at(15, 0, 2),
      endTime: at(16, 0, 2),
      version: created.version,
    });

    const reminders = await prisma.appointmentReminder.findMany({
      where: { appointmentId: created.id },
    });
    expect(reminders.filter((r) => r.status === 'QUEUED')).toHaveLength(1);
    expect(reminders.filter((r) => r.status === 'CANCELLED')).toHaveLength(1);
  });

  it('resolves two simultaneous requests with the same idempotency key to one appointment', async () => {
    const type = await mkType();
    const dto = {
      typeId: type.id,
      title: 'هم‌زمان',
      startTime: at(17, 0, 2),
      endTime: at(18, 0, 2),
      idempotencyKey: uniq('idem-race'),
    };

    const results = await Promise.allSettled([
      service.create(dto as any),
      service.create(dto as any),
    ]);
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(0);

    const ids = results
      .filter((r) => r.status === 'fulfilled')
      .map((r: any) => r.value.id);
    expect(new Set(ids).size).toBe(1);
  });
});

describe('appointments: provider delivery receipts', () => {
  it('reconciles provider evidence once without sending anything', async () => {
    const type = await mkType();
    const appointment = await dbAppointment(type.id, 9, 10);
    const sms = await prisma.smsMessage.create({
      data: {
        phone: '09121112233',
        body: 'یادآوری قرار',
        status: 'SENT',
        provider: 'kavenegar',
        providerId: uniq('provider'),
      },
    });
    const reminder = await prisma.appointmentReminder.create({
      data: {
        appointmentId: appointment.id,
        channel: 'SMS',
        purpose: 'REMINDER',
        scheduledFor: dt(8),
        status: 'SENT',
        dedupeKey: uniq('receipt-dedupe'),
        smsMessageId: sms.id,
        sentAt: dt(8),
      },
    });

    const deliveredAt = dt(9);
    const fakeSms = {
      sendText: jest.fn(),
      getDeliveryReceipt: jest
        .fn()
        .mockResolvedValue({ status: 'DELIVERED', deliveredAt }),
    };
    const fakeEmail = {
      queue: jest.fn(),
      sendById: jest.fn(),
      getDeliveryReceipt: jest.fn(),
    };
    const reconciler = new AppointmentsRemindersService(
      prisma,
      fakeSms as any,
      fakeEmail as any,
    );

    const first = await reconciler.reconcileDeliveryReceipts();
    const after = await prisma.appointmentReminder.findUnique({
      where: { id: reminder.id },
    });
    expect(after?.status).toBe('DELIVERED');
    expect(after?.deliveredAt?.toISOString()).toBe(deliveredAt.toISOString());

    const second = await reconciler.reconcileDeliveryReceipts();
    const again = await prisma.appointmentReminder.findUnique({
      where: { id: reminder.id },
    });
    expect(again?.deliveredAt?.toISOString()).toBe(deliveredAt.toISOString());
    expect(first.delivered).toBeGreaterThanOrEqual(1);
    expect(second.delivered).toBe(0);
    expect(fakeSms.getDeliveryReceipt).toHaveBeenCalledTimes(1);
    expect(fakeSms.sendText).not.toHaveBeenCalled();
    expect(fakeEmail.sendById).not.toHaveBeenCalled();
  });
});
