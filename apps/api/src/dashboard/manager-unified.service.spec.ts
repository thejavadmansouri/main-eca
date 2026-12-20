import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { QualityKpiService } from '../wood-industry/quality-kpi.service';
import { ManagerUnifiedService } from './manager-unified.service';

describe('ManagerUnifiedService (Phase 9)', () => {
  const from = '2026-04-01T00:00:00.000Z';
  const to = '2026-04-30T23:59:59.999Z';

  function makePrismaMock() {
    return {
      notificationBulletin: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      notificationBulletinRecipient: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      adminRequest: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      adminRequestStep: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      correspondence: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      correspondenceReferral: {
        count: jest.fn().mockResolvedValue(0),
      },
      employeeLeave: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      salaryAdvance: {
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      defectDossier: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      stationHandoverLog: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      productionOrder: {
        count: jest.fn().mockResolvedValue(0),
      },
      installationOrder: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      stationShiftHandover: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      appointment: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        upsert: jest.fn(),
      },
    };
  }

  describe('getManagerOverview', () => {
    it('rejects plain STAFF actor without management permissions', async () => {
      const prisma = makePrismaMock();
      const service = new ManagerUnifiedService(prisma as any);

      await expect(
        service.getManagerOverview({
          userId: 'staff-1',
          role: 'STAFF',
          permissions: [],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('gates HR and payroll slices as UNAUTHORIZED for MANAGER without hr:view/hr:payroll/treasury:view', async () => {
      const prisma = makePrismaMock();
      prisma.notificationBulletin.count
        .mockResolvedValueOnce(5) // activePublished
        .mockResolvedValueOnce(2); // pinned
      prisma.notificationBulletinRecipient.findMany.mockResolvedValue([
        { acknowledgedAt: new Date(), acknowledgedVersion: 1, bulletin: { currentVersion: 1 } },
        { acknowledgedAt: null, acknowledgedVersion: 0, bulletin: { currentVersion: 1 } },
      ]);
      prisma.adminRequestStep.count
        .mockResolvedValueOnce(7) // pending
        .mockResolvedValueOnce(2); // overdue
      prisma.correspondenceReferral.count.mockResolvedValue(4);
      prisma.defectDossier.count
        .mockResolvedValueOnce(6) // open
        .mockResolvedValueOnce(3); // under review
      prisma.productionOrder.count.mockResolvedValue(2);
      prisma.installationOrder.count.mockResolvedValue(3);
      prisma.appointment.count.mockResolvedValue(8);

      const mockQualityKpi = {
        getWorkshopQualityKpis: jest.fn().mockResolvedValue({
          scope: { from, to },
          metrics: {
            firstPassYield: {
              key: 'firstPassYield',
              label: 'نرخ تولید سالم در گذر اول (FPY)',
              numerator: 19,
              denominator: 20,
              rate: 95,
              unit: 'PERCENT',
              scope: { from, to },
              availability: 'OK',
              evidence: [],
            },
          },
          costSummary: {
            materialScrapCost: 1_000_000,
            reworkLaborCost: 500_000,
            overheadCost: 0,
            totalDefectCost: 1_500_000,
            reworkMinutes: 45,
            dossierCount: 1,
            currency: 'RIAL',
          },
        }),
      };

      const service = new ManagerUnifiedService(
        prisma as any,
        mockQualityKpi as unknown as QualityKpiService,
      );

      const res = await service.getManagerOverview(
        { userId: 'mgr-1', role: 'MANAGER', permissions: [] },
        { from, to },
      );

      expect(res.bulletins).toMatchObject({
        availability: 'OK',
        activePublishedCount: 5,
        pinnedCount: 2,
        ackCompletionRatePercent: 50,
      });
      expect(res.kartabl).toEqual({
        availability: 'OK',
        pendingApprovalStepsCount: 7,
        overdueSlaStepsCount: 2,
        openSecretariatReferralsCount: 4,
      });
      // never reads confidential correspondence bodies
      expect(prisma.correspondence.findMany).not.toHaveBeenCalled();

      // HR & payroll strictly UNAUTHORIZED without querying DB
      expect(res.hr).toEqual({
        availability: 'UNAUTHORIZED',
        leaves: { availability: 'UNAUTHORIZED' },
        advances: { availability: 'UNAUTHORIZED' },
      });
      expect(prisma.employeeLeave.count).not.toHaveBeenCalled();
      expect(prisma.salaryAdvance.count).not.toHaveBeenCalled();
      expect(prisma.salaryAdvance.aggregate).not.toHaveBeenCalled();

      expect(res.workshopQuality).toMatchObject({
        availability: 'OK',
        openDefectDossiersCount: 6,
        underReviewCount: 3,
        confirmedDefectCostInRange: 1_500_000,
        currency: 'RIAL',
      });
      expect(res.operations).toEqual({
        availability: 'OK',
        delayedProductionOrdersCount: 2,
        activeInstallationsScheduledCount: 3,
        upcomingAppointmentsCount: 8,
        production: {
          availability: 'OK',
          delayedProductionOrdersCount: 2,
          activeInstallationsScheduledCount: 3,
        },
        appointments: {
          availability: 'OK',
          upcomingAppointmentsCount: 8,
        },
      });
    });

    it('separates hr:view leaves from payroll/treasury advances cleanly', async () => {
      const prisma = makePrismaMock();
      prisma.employeeLeave.count
        .mockResolvedValueOnce(4) // pending
        .mockResolvedValueOnce(2); // approved today

      const service = new ManagerUnifiedService(prisma as any);
      const res = await service.getManagerOverview(
        { userId: 'hr-1', role: 'STAFF', permissions: ['hr:view'] },
        { from, to },
      );

      expect(res.hr.availability).toBe('PARTIAL');
      expect(res.hr.leaves).toEqual({
        availability: 'OK',
        pendingLeavesCount: 4,
        approvedLeavesTodayCount: 2,
      });
      expect(res.hr.advances).toEqual({ availability: 'UNAUTHORIZED' });
      expect(res.hr.pendingAdvancesCount).toBeUndefined();
      expect(res.hr.approvedUnpaidAdvancesTotal).toBeUndefined();
      expect(prisma.salaryAdvance.count).not.toHaveBeenCalled();
      expect(prisma.salaryAdvance.aggregate).not.toHaveBeenCalled();

      // Non-HR sections are UNAUTHORIZED for pure hr:view user
      expect(res.bulletins).toEqual({ availability: 'UNAUTHORIZED' });
      expect(res.kartabl).toEqual({ availability: 'UNAUTHORIZED' });
      expect(res.workshopQuality).toEqual({ availability: 'UNAUTHORIZED' });
      expect(res.operations).toEqual({ availability: 'UNAUTHORIZED' });
    });

    it('returns full HR/payroll slices for ADMIN and works without injected QualityKpiService', async () => {
      const prisma = makePrismaMock();
      prisma.employeeLeave.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1);
      prisma.salaryAdvance.count.mockResolvedValue(3);
      prisma.salaryAdvance.aggregate.mockResolvedValue({
        _sum: { amount: 45_000_000 },
      });

      const service = new ManagerUnifiedService(prisma as any); // @Optional QualityKpiService omitted
      const res = await service.getManagerOverview(
        { userId: 'adm-1', role: 'ADMIN', permissions: [] },
        { from, to },
      );

      expect(res.hr.availability).toBe('OK');
      expect(res.hr.pendingLeavesCount).toBe(2);
      expect(res.hr.approvedLeavesTodayCount).toBe(1);
      expect(res.hr.pendingAdvancesCount).toBe(3);
      expect(res.hr.approvedUnpaidAdvancesTotal).toBe(45_000_000);
      expect(res.hr.currency).toBe('RIAL');
      expect(res.workshopQuality.availability).toBe('OK');
      if (res.workshopQuality.availability === 'OK') {
        expect(res.workshopQuality.firstPassYield.availability).toBe('NO_DATA');
        expect(res.workshopQuality.firstPassYield.rate).toBeNull();
      }
    });
  });

  describe('getUnifiedCalendarFeed', () => {
    it('projects leaves, shifts, installations, and appointments read-only with strict anti-leak rules', async () => {
      const prisma = makePrismaMock();

      prisma.employeeLeave.findMany.mockResolvedValue([
        {
          id: 'lv-sick-1',
          employeeId: 'emp-1',
          leaveType: 'SICK',
          status: 'APPROVED',
          startDate: new Date('2026-04-10T00:00:00.000Z'),
          endDate: new Date('2026-04-12T00:00:00.000Z'),
          startTime: null,
          endTime: null,
          reason: 'جراحی دیسک کمر محرمانه',
          medicalCertUrl: '/private/medical/cert-123.pdf',
          managerNotes: 'یادداشت خصوصی مدیر',
          employee: {
            id: 'emp-1',
            firstName: 'سارا',
            lastName: 'احمدی',
            departmentId: 'dept-prod',
          },
        },
        {
          id: 'lv-hour-2',
          employeeId: 'emp-2',
          leaveType: 'HOURLY',
          status: 'APPROVED',
          startDate: new Date('2026-04-11T00:00:00.000Z'),
          endDate: new Date('2026-04-11T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '12:00',
          employee: {
            id: 'emp-2',
            firstName: 'مهدی',
            lastName: 'کریمی',
            departmentId: 'dept-sales',
          },
        },
        {
          id: 'lv-pending-3',
          employeeId: 'emp-3',
          leaveType: 'DAILY',
          status: 'PENDING', // باید اکیداً حذف شود
          startDate: new Date('2026-04-13T00:00:00.000Z'),
          endDate: new Date('2026-04-14T00:00:00.000Z'),
          employee: {
            id: 'emp-3',
            firstName: 'حسین',
            lastName: 'مرادی',
            departmentId: null,
          },
        },
      ]);

      prisma.stationShiftHandover.findMany.mockResolvedValue([
        {
          id: 'sh-1',
          stationCode: 'SAW',
          shiftDate: new Date('2026-04-10T14:00:00.000Z'),
          status: 'ACKNOWLEDGED',
        },
      ]);

      prisma.installationOrder.findMany.mockResolvedValue([
        {
          id: 'inst-1',
          orderNumber: 'INST-1405-0007',
          status: 'SCHEDULED',
          scheduledDate: new Date('2026-04-12T08:00:00.000Z'),
          contactPhone: '09129998877',
          customerSignatureData: 'data:image/png;base64,SECRET_SIG',
          salePrice: 950_000_000,
          depositRequired: 300_000_000,
        },
      ]);

      prisma.appointment.findMany.mockResolvedValue([
        {
          id: 'appt-other',
          title: 'جلسه با تأمین‌کننده',
          status: 'CONFIRMED',
          startTime: new Date('2026-04-11T15:00:00.000Z'),
          endTime: new Date('2026-04-11T16:00:00.000Z'),
          responsibleUserId: 'other-user',
          nextFollowUpOwnerId: null,
          privateNote: 'یادداشت فوق‌محرمانه غیرمالک',
          sourceTranscript: 'متن صوتی محرمانه غیرمالک',
          voiceAudioPath: '/uploads/voice/secret-other.ogg',
          participants: [],
        },
        {
          id: 'appt-mine',
          title: 'قرار شخصی مدیر',
          status: 'SCHEDULED',
          startTime: new Date('2026-04-11T17:00:00.000Z'),
          endTime: new Date('2026-04-11T18:00:00.000Z'),
          responsibleUserId: 'mgr-1',
          nextFollowUpOwnerId: null,
          privateNote: 'یادداشت مالک قرار',
          sourceTranscript: 'رونوشت مالک',
          voiceAudioPath: '/uploads/voice/mine.ogg',
          participants: [],
        },
      ]);

      const service = new ManagerUnifiedService(prisma as any);
      const feed = await service.getUnifiedCalendarFeed(
        { userId: 'mgr-1', role: 'MANAGER', permissions: [] },
        { from, to },
      );

      // NEVER writes into Appointment table
      expect(prisma.appointment.create).not.toHaveBeenCalled();
      expect(prisma.appointment.upsert).not.toHaveBeenCalled();

      expect(feed.counts).toEqual({
        total: 6,
        leaves: 2,
        shifts: 1,
        installations: 1,
        appointments: 2,
      });

      // Verify exact leave item structure and zero medical/type/reason leakage
      const sickLeaveItem = feed.items.find((i) => i.id === 'cal-leave:lv-sick-1');
      expect(sickLeaveItem).toEqual({
        id: 'cal-leave:lv-sick-1',
        kind: 'LEAVE',
        title: 'عدم حضور / مرخصی — سارا احمدی',
        employeeId: 'emp-1',
        employeeName: 'سارا احمدی',
        departmentId: 'dept-prod',
        startTime: '2026-04-10T00:00:00.000Z',
        endTime: '2026-04-12T00:00:00.000Z',
        allDay: true,
        readOnly: true,
      });

      const hourlyLeaveItem = feed.items.find((i) => i.id === 'cal-leave:lv-hour-2');
      expect(hourlyLeaveItem).toMatchObject({
        kind: 'LEAVE',
        allDay: false,
        readOnly: true,
      });

      // PENDING leave excluded
      expect(
        feed.items.find((i) => i.id === 'cal-leave:lv-pending-3'),
      ).toBeUndefined();

      // Verify shift item
      expect(feed.items.find((i) => i.id === 'cal-shift:sh-1')).toEqual({
        id: 'cal-shift:sh-1',
        kind: 'SHIFT',
        title: 'تحویل شیفت SAW',
        stationCode: 'SAW',
        startTime: '2026-04-10T14:00:00.000Z',
        endTime: '2026-04-10T14:00:00.000Z',
        status: 'ACKNOWLEDGED',
        readOnly: true,
      });

      // Verify installation item has ZERO price/deposit/phone/signature
      expect(feed.items.find((i) => i.id === 'cal-inst:inst-1')).toEqual({
        id: 'cal-inst:inst-1',
        kind: 'INSTALLATION',
        title: 'نصب سفارش INST-1405-0007',
        status: 'SCHEDULED',
        startTime: '2026-04-12T08:00:00.000Z',
        endTime: '2026-04-12T08:00:00.000Z',
        readOnly: true,
      });

      // Verify appointment private fields stripped for non-owner, preserved for owner
      const otherAppt = feed.items.find((i) => i.id === 'cal-appt:appt-other');
      expect(otherAppt).toBeDefined();
      expect('privateNote' in otherAppt!).toBe(false);
      expect('sourceTranscript' in otherAppt!).toBe(false);
      expect('voiceAudioPath' in otherAppt!).toBe(false);

      const myAppt = feed.items.find((i) => i.id === 'cal-appt:appt-mine') as any;
      expect(myAppt.privateNote).toBe('یادداشت مالک قرار');
      expect(myAppt.sourceTranscript).toBe('رونوشت مالک');
      expect(myAppt.voiceAudioPath).toBe('/uploads/voice/mine.ogg');

      // Serialized audit across entire feed for forbidden secrets
      const serialized = JSON.stringify(feed);
      expect(serialized).not.toContain('SICK');
      expect(serialized).not.toContain('leaveType');
      expect(serialized).not.toContain('medicalCertUrl');
      expect(serialized).not.toContain('cert-123.pdf');
      expect(serialized).not.toContain('جراحی دیسک');
      expect(serialized).not.toContain('managerNotes');
      expect(serialized).not.toContain('09129998877');
      expect(serialized).not.toContain('SECRET_SIG');
      expect(serialized).not.toContain('950000000');
      expect(serialized).not.toContain('یادداشت فوق‌محرمانه غیرمالک');
      expect(serialized).not.toContain('secret-other.ogg');
    });

    it('rejects missing or invalid calendar range', async () => {
      const prisma = makePrismaMock();
      const service = new ManagerUnifiedService(prisma as any);

      await expect(
        service.getUnifiedCalendarFeed(
          { userId: 'u1', role: 'STAFF', permissions: [] },
          { from: '', to },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.getUnifiedCalendarFeed(
          { userId: 'u1', role: 'STAFF', permissions: [] },
          { from: '2026-05-10T00:00:00.000Z', to: '2026-05-01T00:00:00.000Z' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getUnifiedOperationalReport', () => {
    it('rejects users lacking ADMIN, MANAGER, or reports:view', async () => {
      const prisma = makePrismaMock();
      const service = new ManagerUnifiedService(prisma as any);

      await expect(
        service.getUnifiedOperationalReport(
          { userId: 'hr-only', role: 'STAFF', permissions: ['hr:view'] },
          { from, to },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('aggregates quality, kartabl SLA, bulletin compliance, and gates workforce availability by canViewHr', async () => {
      const prisma = makePrismaMock();

      prisma.stationHandoverLog.findMany.mockResolvedValue([
        {
          id: 'h1',
          productionOrderId: 'o1',
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          operatorUserId: 'op-1',
          operatorName: 'علی',
          status: 'ACCEPTED',
          createdAt: new Date('2026-04-05T10:00:00.000Z'),
        },
        {
          id: 'h2',
          productionOrderId: 'o1',
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          operatorUserId: 'op-1',
          operatorName: 'علی',
          status: 'ACCEPTED',
          createdAt: new Date('2026-04-06T10:00:00.000Z'),
        },
      ]);

      prisma.adminRequest.findMany.mockResolvedValue([
        {
          id: 'req-1',
          status: 'APPROVED',
          submittedAt: new Date('2026-04-05T08:00:00.000Z'),
          decidedAt: new Date('2026-04-05T12:00:00.000Z'), // 4h
        },
        {
          id: 'req-2',
          status: 'REJECTED',
          submittedAt: new Date('2026-04-06T08:00:00.000Z'),
          decidedAt: new Date('2026-04-06T16:00:00.000Z'), // 8h -> avg 6h
        },
        {
          id: 'req-3',
          status: 'PENDING',
          submittedAt: new Date('2026-04-07T08:00:00.000Z'),
          decidedAt: null,
        },
      ]);

      prisma.adminRequestStep.findMany.mockResolvedValue([
        {
          id: 'st-1',
          status: 'APPROVED',
          dueAt: new Date('2026-04-05T18:00:00.000Z'),
          decidedAt: new Date('2026-04-05T12:00:00.000Z'), // on time
        },
        {
          id: 'st-2',
          status: 'APPROVED',
          dueAt: new Date('2026-04-06T10:00:00.000Z'),
          decidedAt: new Date('2026-04-06T16:00:00.000Z'), // breached
        },
      ]);

      prisma.notificationBulletin.findMany.mockResolvedValue([
        {
          id: 'b-1',
          currentVersion: 2,
          requiresAck: true,
          recipients: [
            {
              id: 'r1',
              isActive: true,
              readAt: new Date(),
              readVersion: 2,
              acknowledgedAt: new Date(),
              acknowledgedVersion: 2,
            },
            {
              id: 'r2',
              isActive: true,
              readAt: new Date(),
              readVersion: 2,
              acknowledgedAt: new Date(),
              acknowledgedVersion: 1, // نسخه قدیمی؛ نباید تأییدشده حساب شود
            },
          ],
        },
      ]);

      prisma.employeeLeave.findMany.mockResolvedValue([
        {
          id: 'l1',
          status: 'APPROVED',
          days: 2,
          hours: 0,
          employee: {
            departmentId: 'd-wood',
            department: { id: 'd-wood', name: 'تولید و کارگاه' },
          },
        },
        {
          id: 'l2',
          status: 'APPROVED',
          days: 0.5,
          hours: 4,
          employee: {
            departmentId: 'd-wood',
            department: { id: 'd-wood', name: 'تولید و کارگاه' },
          },
        },
      ]);

      const service = new ManagerUnifiedService(prisma as any);

      // 1) reports:view WITHOUT hr:view -> workforceAvailability === UNAUTHORIZED
      const withoutHr = await service.getUnifiedOperationalReport(
        { userId: 'rep-1', role: 'STAFF', permissions: ['reports:view'] },
        { from, to },
      );

      expect(withoutHr.quality.metrics.firstPassYield.rate).toBe(100);
      expect(withoutHr.kartablSla).toEqual({
        availability: 'OK',
        totalSubmitted: 3,
        approvedCount: 1,
        rejectedCount: 1,
        pendingCount: 1,
        averageResolutionHours: 6,
        breachedSlaStepsCount: 1,
        totalTrackedSlaSteps: 2,
        slaComplianceRatePercent: 50,
      });
      expect(withoutHr.bulletinCompliance).toEqual({
        availability: 'OK',
        publishedBulletinsCount: 1,
        ackRequiredBulletinsCount: 1,
        totalActiveRecipients: 2,
        readRecipientsCount: 2,
        ackRequiredRecipientsCount: 2,
        acknowledgedRecipientsCount: 1,
        readRatePercent: 100,
        ackRatePercent: 50,
      });
      expect(withoutHr.workforceAvailability).toEqual({
        availability: 'UNAUTHORIZED',
      });
      expect(prisma.employeeLeave.findMany).not.toHaveBeenCalled();

      // 2) reports:view WITH hr:view -> grouped by department, zero medical/payroll fields
      const withHr = await service.getUnifiedOperationalReport(
        {
          userId: 'rep-hr',
          role: 'STAFF',
          permissions: ['reports:view', 'hr:view'],
        },
        { from, to },
      );

      expect(withHr.workforceAvailability).toEqual({
        availability: 'OK',
        totalApprovedLeavesCount: 2,
        totalLeaveDays: 2.5,
        totalLeaveHours: 4,
        byDepartment: [
          {
            departmentId: 'd-wood',
            departmentName: 'تولید و کارگاه',
            approvedLeavesCount: 2,
            totalDays: 2.5,
            totalHours: 4,
          },
        ],
      });

      // Verify select clause did NOT request medical/reason/leaveType
      const leaveQueryArg = prisma.employeeLeave.findMany.mock.calls[0][0];
      expect(leaveQueryArg.select.medicalCertUrl).toBeUndefined();
      expect(leaveQueryArg.select.reason).toBeUndefined();
      expect(leaveQueryArg.select.leaveType).toBeUndefined();
    });

    it('07.09-F06: fails closed on missing or identity-less actor across getManagerOverview, getUnifiedCalendarFeed, and getUnifiedOperationalReport', async () => {
      const prisma = makePrismaMock();
      const service = new ManagerUnifiedService(prisma as any);

      for (const badActor of [undefined, null, {}] as any[]) {
        await expect(service.getManagerOverview(badActor)).rejects.toBeInstanceOf(
          ForbiddenException,
        );
        await expect(
          service.getUnifiedCalendarFeed(badActor, { from, to }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        await expect(
          service.getUnifiedOperationalReport(badActor, { from, to }),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
    });
  });

  describe('07.09-F07: per-submodule UNLICENSED/UNAUTHORIZED separation & Tehran day boundary', () => {
    const originalLicense = process.env.KARDO_LICENSE_COMPANY_ID;

    afterEach(() => {
      jest.useRealTimers();
      if (originalLicense === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
      else process.env.KARDO_LICENSE_COMPANY_ID = originalLicense;
    });

    it('07.09-F07: separates UNLICENSED submodules in operations & quality across production-only, appointments-only, full, and empty contracts without fake 0 or NO_DATA', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-f07';
      const activeModules = jest.fn();
      const adminActor = { userId: 'adm-f07', role: 'ADMIN', permissions: ['*'] };

      // 1) production-only contract: operations.appointments is UNLICENSED (no upcomingAppointmentsCount=0), hr slices UNLICENSED
      activeModules.mockResolvedValue({ modules: ['production'] });
      const prismaProd = makePrismaMock();
      prismaProd.productionOrder.count.mockResolvedValue(4);
      prismaProd.installationOrder.count.mockResolvedValue(2);
      const svcProd = new ManagerUnifiedService(prismaProd as any, undefined, { activeModules } as any);

      const ovProd = await svcProd.getManagerOverview(adminActor, { from, to });
      expect(ovProd.operations).toMatchObject({
        availability: 'PARTIAL',
        delayedProductionOrdersCount: 4,
        activeInstallationsScheduledCount: 2,
        production: {
          availability: 'OK',
          delayedProductionOrdersCount: 4,
          activeInstallationsScheduledCount: 2,
        },
        appointments: { availability: 'UNLICENSED' },
      });
      expect((ovProd.operations as any).upcomingAppointmentsCount).toBeUndefined();
      expect(prismaProd.appointment.count).not.toHaveBeenCalled();
      expect(ovProd.hr.leaves).toEqual({ availability: 'UNLICENSED' });
      expect(ovProd.hr.advances).toEqual({ availability: 'UNLICENSED' });

      const repProd = await svcProd.getUnifiedOperationalReport(adminActor, { from, to });
      expect((repProd.quality as any).availability).toBe('OK');
      expect((repProd.workforceAvailability as any).moduleStatus).toBe('UNLICENSED');

      // 2) appointments-only contract: operations.production is UNLICENSED (no delayed=0), quality metrics are UNLICENSED (NEVER NO_DATA or 0)
      activeModules.mockResolvedValue({ modules: ['appointments'] });
      const prismaAppt = makePrismaMock();
      prismaAppt.appointment.count.mockResolvedValue(6);
      const svcAppt = new ManagerUnifiedService(prismaAppt as any, undefined, { activeModules } as any);

      const ovAppt = await svcAppt.getManagerOverview(adminActor, { from, to });
      expect(ovAppt.operations).toMatchObject({
        availability: 'PARTIAL',
        upcomingAppointmentsCount: 6,
        production: { availability: 'UNLICENSED' },
        appointments: { availability: 'OK', upcomingAppointmentsCount: 6 },
      });
      expect((ovAppt.operations as any).delayedProductionOrdersCount).toBeUndefined();
      expect((ovAppt.operations as any).activeInstallationsScheduledCount).toBeUndefined();
      expect(prismaAppt.productionOrder.count).not.toHaveBeenCalled();
      expect(prismaAppt.installationOrder.count).not.toHaveBeenCalled();
      expect(ovAppt.workshopQuality).toMatchObject({
        availability: 'UNAUTHORIZED',
        reason: 'UNLICENSED',
      });

      const repAppt = await svcAppt.getUnifiedOperationalReport(adminActor, { from, to });
      expect((repAppt.quality as any).availability).toBe('UNLICENSED');
      expect((repAppt.quality.metrics.firstPassYield as any).availability).toBe('UNLICENSED');
      expect((repAppt.quality.metrics.firstPassYield as any).numerator).toBeNull();
      expect((repAppt.quality.metrics.totalDefectCost as any).availability).toBe('UNLICENSED');
      expect((repAppt.quality.costSummary as any).totalDefectCost).toBeNull();

      // 3) full contract: production + appointments + hr -> operations OK with both submodules OK
      activeModules.mockResolvedValue({ modules: ['production', 'appointments', 'hr'] });
      const prismaFull = makePrismaMock();
      prismaFull.productionOrder.count.mockResolvedValue(1);
      prismaFull.installationOrder.count.mockResolvedValue(2);
      prismaFull.appointment.count.mockResolvedValue(3);
      const svcFull = new ManagerUnifiedService(prismaFull as any, undefined, { activeModules } as any);

      const ovFull = await svcFull.getManagerOverview(adminActor, { from, to });
      expect(ovFull.operations).toMatchObject({
        availability: 'OK',
        delayedProductionOrdersCount: 1,
        activeInstallationsScheduledCount: 2,
        upcomingAppointmentsCount: 3,
        production: {
          availability: 'OK',
          delayedProductionOrdersCount: 1,
          activeInstallationsScheduledCount: 2,
        },
        appointments: {
          availability: 'OK',
          upcomingAppointmentsCount: 3,
        },
      });
      expect(ovFull.hr.availability).toBe('OK');

      // 4) empty contract: all licensed submodules report UNLICENSED, zero DB queries, zero fake 0s
      activeModules.mockResolvedValue({ modules: [] });
      const prismaEmpty = makePrismaMock();
      const svcEmpty = new ManagerUnifiedService(prismaEmpty as any, undefined, { activeModules } as any);

      const ovEmpty = await svcEmpty.getManagerOverview(adminActor, { from, to });
      expect(ovEmpty.operations).toMatchObject({
        availability: 'UNAUTHORIZED',
        reason: 'UNLICENSED',
        production: { availability: 'UNLICENSED' },
        appointments: { availability: 'UNLICENSED' },
      });
      expect((ovEmpty.operations as any).delayedProductionOrdersCount).toBeUndefined();
      expect((ovEmpty.operations as any).upcomingAppointmentsCount).toBeUndefined();
      expect(prismaEmpty.productionOrder.count).not.toHaveBeenCalled();
      expect(prismaEmpty.appointment.count).not.toHaveBeenCalled();
    });

    it('07.09-F07: computeHrOverview uses Tehran day boundaries (tehran-day.ts) rather than server local midnight', async () => {
      // 21:00 UTC on May 1 = 00:30 Tehran on May 2 -> Tehran day is [2026-05-01T20:30:00.000Z, 2026-05-02T20:29:59.999Z]
      jest.useFakeTimers().setSystemTime(new Date('2026-05-01T21:00:00.000Z'));
      delete process.env.KARDO_LICENSE_COMPANY_ID;
      const prisma = makePrismaMock();
      const service = new ManagerUnifiedService(prisma as any);

      await service.getManagerOverview({ userId: 'adm-tz', role: 'ADMIN', permissions: ['*'] });

      expect(prisma.employeeLeave.count).toHaveBeenNthCalledWith(2, {
        where: {
          status: 'APPROVED',
          startDate: { lte: new Date('2026-05-02T20:29:59.999Z') },
          endDate: { gte: new Date('2026-05-01T20:30:00.000Z') },
        },
      });
    });
  });
});
