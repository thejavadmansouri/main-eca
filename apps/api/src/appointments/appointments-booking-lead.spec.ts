import { AppointmentsService } from './appointments.service';

describe('public booking lead time', () => {
  afterEach(() => { jest.useRealTimers(); });
  const now = new Date('2026-12-20T06:00:00Z');
  function setup() {
    jest.useFakeTimers().setSystemTime(now);
    const db = {
      appointmentSettings: { findFirst: async () => ({ bookingLeadMinutes: 90 }) },
      appointmentResourceAssignment: { findMany: async () => [] },
      appointment: { findUnique: async () => ({ type: { durationMinutes: 30 }, resourceAssignments: [] }) },
    };
    const service = new AppointmentsService(db as any, {} as any);
    return service;
  }

  it('shows slots starting at the configured boundary', async () => {
    const service = setup();
    const { free } = await service.availability({
      from: now.toISOString(), to: '2026-12-20T08:30:00Z', resourceIds: [], durationMinutes: 30,
    });
    expect(free[0]?.startTime).toBe('2026-12-20T07:30:00.000Z');
  });

  it('rejects a direct request before the boundary', async () => {
    const service = setup();
    jest.spyOn(service as any, 'validLink').mockResolvedValue({ purpose: 'BOOK', appointmentId: 'a' });
    await expect(service.publicBook('token', { startTime: '2026-12-20T07:29:59Z', name: 'Test' }))
      .rejects.toThrow('برای رزرو');
  });
});

describe('standalone booking link', () => {
  it('uses the selected active resource and rejects bookings after deactivation', async () => {
    const resource = { isActive: true, userId: null };
    const db = {
      appointmentBookingLink: {
        create: jest.fn(async ({ data }) => data),
        findUnique: jest.fn(),
      },
      appointmentType: { findUnique: async () => ({ isActive: true, title: 'Visit', durationMinutes: 30 }) },
      appointmentResource: { findUnique: async () => resource },
      appointmentSettings: { findFirst: async () => ({ timezone: 'Asia/Tehran' }) },
    };
    const svc = new AppointmentsService(db as any, {} as any);
    const link = await svc.createBookingLink({ purpose: 'BOOK', typeId: 't', resourceId: 'r' });
    db.appointmentBookingLink.findUnique.mockResolvedValue(link);
    const availability = jest.spyOn(svc, 'availability').mockResolvedValue({ busy: [], free: [] });
    await svc.publicAvailability(link.token, '2030-01-02', '2030-01-03');
    expect(availability).toHaveBeenCalledWith(expect.objectContaining({ resourceIds: ['r'], durationMinutes: 30 }));
    resource.isActive = false;
    await expect(svc.publicBook(link.token, { name: 'Test', startTime: '2030-01-02T08:00:00Z' })).rejects.toThrow('فعال نیست');
  });
});
