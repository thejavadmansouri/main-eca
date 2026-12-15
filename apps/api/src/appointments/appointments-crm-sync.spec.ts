import { AppointmentsService } from './appointments.service';

describe('AppointmentsService <-> CRM bidirectional sync', () => {
  function makeMockContext(leadNextFollowUp: Date | null) {
    const activityCreates: any[] = [];
    const leadUpdates: any[] = [];
    const leadCreates: any[] = [];
    const tx: any = {
      appointmentType: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'type-1',
          code: 'MEASUREMENT_VISIT',
          title: 'بازدید اندازه‌گیری',
          isActive: true,
          bufferBeforeMinutes: 0,
          bufferAfterMinutes: 0,
        }),
      },
      appointment: {
        create: jest.fn(async ({ data }: any) => ({
          id: 'appt-1',
          version: 1,
          ...data,
          type: {
            id: 'type-1',
            code: 'MEASUREMENT_VISIT',
            title: 'بازدید اندازه‌گیری',
          },
          guests: [],
          resourceAssignments: [],
        })),
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      appointmentHistory: {
        create: jest.fn().mockResolvedValue({}),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      crmLead: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'lead-1',
          nextFollowUp: leadNextFollowUp,
        }),
        update: jest.fn(async (args: any) => {
          leadUpdates.push(args);
          return args;
        }),
        create: jest.fn(async (args: any) => {
          leadCreates.push(args);
          return { id: 'lead-created-1', ...args.data };
        }),
      },
      crmLeadActivity: {
        create: jest.fn(async (args: any) => {
          activityCreates.push(args);
          return args;
        }),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma: any = {
      appointmentType: tx.appointmentType,
      appointment: tx.appointment,
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const reminders: any = {
      scheduleForAppointment: jest.fn().mockResolvedValue(1),
      cancelQueuedForAppointment: jest.fn().mockResolvedValue({ count: 1 }),
    };
    return { tx, prisma, reminders, activityCreates, leadUpdates, leadCreates };
  }

  it('logs CrmLeadActivity on create and fills nextFollowUp ONLY when lead.nextFollowUp is null', async () => {
    const start = new Date('2030-06-10T10:00:00.000Z');
    const end = new Date('2030-06-10T11:00:00.000Z');

    // Case A: manual nextFollowUp is null -> auto-filled
    const ctxNull = makeMockContext(null);
    const svcA = new AppointmentsService(ctxNull.prisma, ctxNull.reminders);
    await svcA.create(
      {
        typeId: 'type-1',
        title: 'اندازه‌گیری پروژه رضایی',
        crmLeadId: 'lead-1',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
      { id: 'u1', fullName: 'فروشنده یک' },
    );
    expect(ctxNull.activityCreates).toHaveLength(1);
    expect(ctxNull.activityCreates[0].data).toMatchObject({
      leadId: 'lead-1',
      activityType: 'MEASUREMENT_VISIT',
    });
    expect(ctxNull.leadUpdates).toHaveLength(1);
    expect(ctxNull.leadUpdates[0].data.nextFollowUp).toEqual(start);

    // Case B: manual nextFollowUp already exists -> NOT overwritten by default
    const manualDate = new Date('2030-06-05T08:00:00.000Z');
    const ctxExisting = makeMockContext(manualDate);
    const svcB = new AppointmentsService(ctxExisting.prisma, ctxExisting.reminders);
    await svcB.create(
      {
        typeId: 'type-1',
        title: 'اندازه‌گیری پروژه رضایی',
        crmLeadId: 'lead-1',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
      { id: 'u1', fullName: 'فروشنده یک' },
    );
    expect(ctxExisting.activityCreates).toHaveLength(1);
    expect(ctxExisting.leadUpdates).toHaveLength(0);
  });

  it('overwrites CrmLead.nextFollowUp when syncCrmFollowUp === true on outcome & reschedule', async () => {
    const manualDate = new Date('2030-06-05T08:00:00.000Z');
    const ctx = makeMockContext(manualDate);
    ctx.tx.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      title: 'جلسه شوروم',
      crmLeadId: 'lead-1',
      timezone: 'Asia/Tehran',
      status: 'SCHEDULED',
      startTime: new Date('2030-06-10T10:00:00.000Z'),
      endTime: new Date('2030-06-10T11:00:00.000Z'),
      version: 1,
      type: {
        id: 'type-1',
        code: 'SHOWROOM_MEETING',
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
      },
      resourceAssignments: [],
    });

    const svc = new AppointmentsService(ctx.prisma, ctx.reminders);
    const newFollowUp = '2030-06-20T09:00:00.000Z';

    await svc.setOutcome(
      'appt-1',
      {
        version: 1,
        outcome: 'توافق اولیه',
        nextFollowUpAt: newFollowUp,
        syncCrmFollowUp: true,
      },
      { id: 'u1', fullName: 'مدیر فروش' },
    );

    expect(ctx.activityCreates).toHaveLength(1);
    expect(ctx.activityCreates[0].data.title).toContain('نتیجهٔ قرار');
    expect(ctx.leadUpdates).toHaveLength(1);
    expect(ctx.leadUpdates[0].data.nextFollowUp).toEqual(new Date(newFollowUp));
  });

  it('logs CrmLeadActivity on cancel without altering nextFollowUp', async () => {
    const ctx = makeMockContext(new Date('2030-06-05T08:00:00.000Z'));
    ctx.tx.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      title: 'بازدید',
      crmLeadId: 'lead-1',
      version: 1,
    });
    const svc = new AppointmentsService(ctx.prisma, ctx.reminders);
    await svc.cancel('appt-1', { version: 1, reason: 'سفر کارفرما' });
    expect(ctx.activityCreates).toHaveLength(1);
    expect(ctx.activityCreates[0].data.description).toContain('سفر کارفرما');
    expect(ctx.leadUpdates).toHaveLength(0);
  });

  it('creates a CrmLead atomically and links crmLeadId when createCrmLead is true', async () => {
    const ctx = makeMockContext(null);
    const svc = new AppointmentsService(ctx.prisma, ctx.reminders);
    const created: any = await svc.create({
      typeId: 'type-1',
      title: 'پروژه کمد دیواری نیاوران',
      createCrmLead: true,
      guests: [{ name: 'خانم محمدی', phone: '09121112233' }],
      startTime: '2030-06-15T10:00:00.000Z',
      endTime: '2030-06-15T11:00:00.000Z',
    });

    expect(ctx.leadCreates).toHaveLength(1);
    expect(ctx.leadCreates[0].data).toMatchObject({
      title: 'پروژه کمد دیواری نیاوران',
      contactName: 'خانم محمدی',
      contactPhone: '09121112233',
      stage: 'MEASUREMENT',
    });
    expect(created.crmLeadId).toBe('lead-created-1');
  });
});
