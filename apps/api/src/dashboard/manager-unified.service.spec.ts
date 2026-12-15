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
  });
});
