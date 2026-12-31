import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HrSummaryService, type HrSummaryActor } from './hr-summary.service';
import {
  CreateProfileRecordDto,
  DecideHrWorkflowDto,
  SubmitAdvanceWithWorkflowDto,
  UpsertAttendanceDto,
} from './dto/hr-phase6.dto';

function buildMocks() {
  const prisma: any = {
    $transaction: jest.fn((cb: (tx: any) => Promise<any>) => cb(prisma)),
    employee: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    payrollSetting: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    employeeLeave: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn().mockResolvedValue({}),
    },
    salaryAdvance: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn().mockResolvedValue({}),
    },
    employeeAttendance: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
    },
    employeeProfileRecord: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    operatorWorkSession: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    stationHandoverLog: {
      count: jest.fn().mockResolvedValue(0),
    },
    defectDossier: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    workshopTool: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    workflowTemplate: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    adminRequest: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
  };

  const officeAutomation: any = {
    createRequest: jest.fn(),
    decideRequest: jest.fn(),
  };

  const events: any = {
    broadcast: jest.fn(),
    sendToUsers: jest.fn(),
  };

  const service = new HrSummaryService(prisma, officeAutomation, events);
  return { prisma, officeAutomation, events, service };
}

const baseEmployee = {
  id: 'emp-1',
  personnelCode: 'EMP-1001',
  firstName: 'علی',
  lastName: 'رضایی',
  jobTitle: 'اپراتور CNC',
  isActive: true,
  hireDate: new Date('2025-03-21T00:00:00.000Z'),
  userId: 'user-emp-1',
  supervisorUserId: 'user-sup-1',
  departmentId: 'dep-1',
  department: {
    id: 'dep-1',
    name: 'کارگاه تولید',
    code: 'PROD',
    managerUserId: 'user-mgr-1',
  },
  supervisorUser: {
    id: 'user-sup-1',
    fullName: 'سرپرست کارگاه',
    username: 'sup1',
  },
  user: {
    id: 'user-emp-1',
    fullName: 'علی رضایی',
    username: 'ali',
    role: 'STAFF',
  },
};

describe('HrSummaryService (Phase 6)', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ۱) خلاصهٔ پرونده، ACL، داده‌های ناموجود و عدم اختلاط مالی/کیفیت
  // ══════════════════════════════════════════════════════════════════════════

  it('posts a salary only once and closes the last paid period',async()=>{
      const {prisma,service}=buildMocks();
      const treasuryPayer: HrSummaryActor={userId:'payer',role:'STAFF',permissions:['treasury:payroll_pay']};
      Object.assign(prisma, {
        treasuryAccount:{findUnique:jest.fn().mockResolvedValue({isActive:true,type:'BANK'}),updateMany:jest.fn().mockResolvedValue({count:1})},
        voucher:{findFirst:jest.fn().mockResolvedValue(null),create:jest.fn().mockResolvedValue({id:'voucher'})},
        treasuryTransaction:{create:jest.fn()},
      });
      const paidSlip = {id:'s',periodId:'p',status:'PAID',voucherId:'voucher'};
      Object.assign(prisma, {
        $queryRaw:jest.fn(),
        payrollSlip:{findUnique:jest.fn().mockResolvedValueOnce({id:'s',periodId:'p',status:'CONFIRMED',netPayable:10000}).mockResolvedValue(paidSlip),update:jest.fn().mockResolvedValue(paidSlip),count:jest.fn().mockResolvedValue(0)},
        payrollPeriod:{findUnique:jest.fn().mockResolvedValue({status:'FINALIZED'}),update:jest.fn()},
      });
      Object.assign(prisma.salaryAdvance,{aggregate:jest.fn().mockResolvedValue({_sum:{amount:0}})});
      const paidOnce=await service.paySalary(treasuryPayer,'s','bank');
      const replay=await service.paySalary(treasuryPayer,'s','bank');
      expect(replay).toEqual(paidOnce);
      expect((prisma as any).treasuryAccount.updateMany).toHaveBeenCalledTimes(1);
      expect((prisma as any).payrollPeriod.update).toHaveBeenCalledWith({where:{id:'p'},data:{status:'PAID'}});

  });

  describe('getEmployeeSummary', () => {
    it('برای کاربر نامرتبط بدون مجوز hr:view خطای ForbiddenException می‌دهد', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);

      const outsider: HrSummaryActor = {
        userId: 'user-outsider',
        role: 'STAFF',
        permissions: ['wood:shop_floor'],
      };

      await expect(
        service.getEmployeeSummary(outsider, 'emp-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('برای سرپرست مستقیم دسترسی خلاصه می‌دهد اما مساعده را UNAUTHORIZED و رکورد محرمانه را مخفی می‌کند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);
      prisma.employeeProfileRecord.findMany.mockResolvedValue([
        {
          id: 'rec-pub',
          employeeId: 'emp-1',
          kind: 'POSITIVE',
          title: 'تقدیرنامه کاهش پرت ورق',
          description: 'کاهش ۱۰ درصدی ضایعات',
          stationCode: 'CNC',
          level: null,
          eventDate: new Date('2026-05-01T00:00:00.000Z'),
          expiresAt: null,
          isConfidential: false,
          recordedById: 'user-mgr-1',
          recordedBy: { id: 'user-mgr-1', fullName: 'مدیر تولید', username: 'mgr' },
          createdAt: new Date('2026-05-01T00:00:00.000Z'),
        },
        {
          id: 'rec-sec',
          employeeId: 'emp-1',
          kind: 'NOTE',
          title: 'یادداشت محرمانه انضباطی',
          description: 'فقط برای مدیریت کارگزینی',
          stationCode: null,
          level: null,
          eventDate: null,
          expiresAt: null,
          isConfidential: true,
          recordedById: 'admin-1',
          recordedBy: { id: 'admin-1', fullName: 'مدیر کل', username: 'admin' },
          createdAt: new Date('2026-05-02T00:00:00.000Z'),
        },
      ]);

      const supervisor: HrSummaryActor = {
        userId: 'user-sup-1',
        role: 'STAFF',
        permissions: ['workshop:supervisor'],
      };

      const summary = await service.getEmployeeSummary(supervisor, 'emp-1', {
        from: '2026-04-01',
        to: '2026-06-01',
      });

      expect(summary.advances).toEqual({
        availability: 'UNAUTHORIZED',
        data: null,
        missingReason: expect.any(String),
      });
      expect(prisma.salaryAdvance.findMany).not.toHaveBeenCalled();

      // نبود رکورد حضور و غیاب = MISSING_DATA (هرگز صفر غیبت نیست!)
      expect(summary.attendance).toEqual({
        availability: 'MISSING_DATA',
        data: null,
        missingReason: 'رکورد حضور و غیاب رسمی در این بازه ثبت نشده است.',
      });

      // رکورد محرمانه برای سرپرست حذف می‌شود
      expect(summary.records.data?.positive).toHaveLength(1);
      expect(summary.records.data?.notes).toHaveLength(0);
      expect(summary.permissions.canViewConfidential).toBe(false);
      expect(summary.permissions.canViewAdvances).toBe(false);
    });

    it('برای دارندهٔ hr:view تنها، بخش مساعده UNAUTHORIZED می‌ماند و APPROVED از PAID/totalReceived جدا است', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);

      const hrViewOnly: HrSummaryActor = {
        userId: 'hr-viewer',
        role: 'STAFF',
        permissions: ['hr:view'],
      };
      const viewerSummary = await service.getEmployeeSummary(hrViewOnly, 'emp-1');
      expect(viewerSummary.advances.availability).toBe('UNAUTHORIZED');
      expect(viewerSummary.advances.data).toBeNull();

      // حالا با مجوز hr:view + treasury:view (یا خود کارمند / hr:payroll / hr:manage)
      prisma.salaryAdvance.findMany.mockResolvedValue([
        { id: 'a1', amount: 10_000_000, status: 'PENDING' },
        { id: 'a2', amount: 25_000_000, status: 'APPROVED' }, // تأییدشده اما هنوز پرداخت نشده!
        { id: 'a3', amount: 15_000_000, status: 'PAID' }, // پرداخت‌شده، باز برای کسر
        { id: 'a4', amount: 30_000_000, status: 'DEDUCTED' }, // کسرشده در فیش
        { id: 'a5', amount: 5_000_000, status: 'REJECTED' },
      ]);

      const payrollActor: HrSummaryActor = {
        userId: 'hr-payroll-1',
        role: 'STAFF',
        permissions: ['hr:view', 'hr:payroll'],
      };
      const summary = await service.getEmployeeSummary(payrollActor, 'emp-1');

      expect(summary.advances.availability).toBe('OK');
      expect(summary.advances.data).toEqual({
        pendingTotal: 10_000_000,
        pendingCount: 1,
        approvedUnpaidTotal: 25_000_000,
        approvedUnpaidCount: 1,
        paidOpenTotal: 15_000_000,
        paidOpenCount: 1,
        deductedTotal: 30_000_000,
        deductedCount: 1,
        rejectedCount: 1,
        totalReceived: 45_000_000, // فقط PAID + DEDUCTED (هرگز APPROVED شامل نمی‌شود!)
        currency: 'RIAL',
      });
    });

    it('مرخصی‌ها را با سیاست‌های قابل تنظیم PayrollSetting محاسبه کرده و فقط APPROVED را از مانده کم می‌کند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);
      prisma.payrollSetting.findUnique.mockResolvedValue({
        year: 1405,
        longTermLeaveThresholdDays: 7,
        maxHourlyLeaveHoursPerDay: 3,
        dailyWorkHours: 10,
        annualLeaveEntitlementDays: 26,
      });

      prisma.employeeLeave.findMany.mockResolvedValue([
        // مرخصی ساعتی تأییدشده: ۳ ساعت با روز کاری ۱۰ ساعت = 0.3 روز
        {
          id: 'l1',
          leaveType: 'HOURLY',
          status: 'APPROVED',
          startDate: new Date('2026-04-10T08:00:00.000Z'),
          endDate: new Date('2026-04-10T11:00:00.000Z'),
          hours: 3,
          days: 0.3,
          isLongTerm: false,
        },
        // مرخصی روزانه ۵ روزه (با آستانه ۷ روز، بلندمدت نیست!)
        {
          id: 'l2',
          leaveType: 'DAILY',
          status: 'APPROVED',
          startDate: new Date('2026-04-12T00:00:00.000Z'),
          endDate: new Date('2026-04-16T23:59:59.999Z'),
          hours: 0,
          days: 5,
          isLongTerm: false,
        },
        // مرخصی روزانه ۸ روزه (بلندمدت >= ۷ روز)
        {
          id: 'l3',
          leaveType: 'DAILY',
          status: 'APPROVED',
          startDate: new Date('2026-05-01T00:00:00.000Z'),
          endDate: new Date('2026-05-08T23:59:59.999Z'),
          hours: 0,
          days: 8,
          isLongTerm: true,
        },
        // مرخصی استعلاجی ۲ روزه (از مانده استحقاقی کم نمی‌شود)
        {
          id: 'l4',
          leaveType: 'SICK',
          status: 'APPROVED',
          startDate: new Date('2026-05-10T00:00:00.000Z'),
          endDate: new Date('2026-05-11T23:59:59.999Z'),
          hours: 0,
          days: 2,
          isLongTerm: false,
        },
        // مرخصی در انتظار تأیید — نباید در مصرف/مانده حساب شود!
        {
          id: 'l5',
          leaveType: 'DAILY',
          status: 'PENDING',
          startDate: new Date('2026-05-20T00:00:00.000Z'),
          endDate: new Date('2026-05-24T23:59:59.999Z'),
          hours: 0,
          days: 5,
          isLongTerm: false,
        },
        // مرخصی ردشده — نادیده گرفته می‌شود
        {
          id: 'l6',
          leaveType: 'UNPAID',
          status: 'REJECTED',
          startDate: new Date('2026-05-25T00:00:00.000Z'),
          endDate: new Date('2026-05-26T23:59:59.999Z'),
          hours: 0,
          days: 2,
          isLongTerm: false,
        },
      ]);

      const selfActor: HrSummaryActor = {
        userId: 'user-emp-1',
        role: 'STAFF',
        permissions: [],
      };

      const summary = await service.getEmployeeSummary(selfActor, 'emp-1', {
        from: '2026-03-21',
        to: '2026-06-21',
        year: 1405,
      });

      expect(summary.leave.availability).toBe('OK');
      expect(summary.leave.data).toEqual({
        hourlyCount: 1,
        hourlyHours: 3,
        dailyDays: 13,
        longTermCount: 1,
        longTermDays: 8,
        sickDays: 2,
        unpaidDays: 0,
        pendingCount: 1,
        annualEntitledDays: 26,
        annualUsedDays: 13.3,
        annualRemainingDays: 12.7,
        longTermThresholdDays: 7,
        maxHourlyLeaveHoursPerDay: 3,
      });
    });

    it('در صورت نبود حساب کاربری متصل، workloadAndQuality را MISSING_DATA برمی‌گرداند و حضور و غیاب/کیفیت را دقیق تفکیک می‌کند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue({
        ...baseEmployee,
        userId: null,
      });
      prisma.employeeAttendance.findMany.mockResolvedValue([
        { status: 'PRESENT', workedMinutes: 480, delayMinutes: 0, overtimeMinutes: 30 },
        { status: 'LATE', workedMinutes: 450, delayMinutes: 30, overtimeMinutes: 0 },
        { status: 'LEAVE', workedMinutes: 0, delayMinutes: 0, overtimeMinutes: 0 },
        { status: 'UNAUTHORIZED_ABSENCE', workedMinutes: 0, delayMinutes: 0, overtimeMinutes: 0 },
      ]);

      const admin: HrSummaryActor = { userId: 'admin-1', role: 'ADMIN', permissions: [] };
      const summary = await service.getEmployeeSummary(admin, 'emp-1');

      expect(summary.workloadAndQuality).toEqual({
        availability: 'MISSING_DATA',
        data: null,
        missingReason: 'حساب کاربری به این پرونده متصل نیست.',
      });
      expect(prisma.operatorWorkSession.findMany).not.toHaveBeenCalled();
      expect(prisma.defectDossier.findMany).not.toHaveBeenCalled();

      expect(summary.attendance.availability).toBe('OK');
      expect(summary.attendance.data).toMatchObject({
        presentDays: 2,
        lateDays: 1,
        leaveDays: 1,
        unauthorizedAbsenceDays: 1,
        totalWorkedMinutes: 930,
        totalDelayMinutes: 30,
        totalOvertimeMinutes: 30,
        recordedDays: 4,
      });
    });

    it('در بخش کیفیت فقط پرونده‌های خرابی CONFIRMED با hasEvidence=true را منتسب می‌کند و ابزارهای تحویلی را برمی‌گرداند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);
      prisma.operatorWorkSession.findMany.mockResolvedValue([
        { id: 's1', stationCode: 'CNC', durationMinutes: 120 },
        { id: 's2', stationCode: 'CUTTING', durationMinutes: 95 },
      ]);
      prisma.stationHandoverLog.count.mockResolvedValue(18);
      prisma.defectDossier.findMany.mockResolvedValue([
        {
          id: 'd1',
          responsibleUserId: 'user-emp-1',
          attributionStatus: 'CONFIRMED',
          hasEvidence: true,
          reworkMinutes: 40,
        },
        // پرونده بدون مدرک حتی اگر از mock برگردد باید فیلتر دفاعی شود
        {
          id: 'd2',
          responsibleUserId: 'user-emp-1',
          attributionStatus: 'CONFIRMED',
          hasEvidence: false,
          reworkMinutes: 60,
        },
        // پرونده تأییدنشده نباید شمارش شود
        {
          id: 'd3',
          responsibleUserId: 'user-emp-1',
          attributionStatus: 'UNCONFIRMED',
          hasEvidence: true,
          reworkMinutes: 30,
        },
      ]);
      prisma.workshopTool.findMany.mockResolvedValue([
        {
          id: 'tool-1',
          code: 'CNC-02',
          name: 'مته فرز کارباید',
          toolType: 'CNC_BIT',
          status: 'ACTIVE',
          machineName: 'CNC-1',
          location: 'کارگاه ۱',
          updatedAt: new Date('2026-05-01T00:00:00.000Z'),
        },
      ]);

      const admin: HrSummaryActor = { userId: 'admin-1', role: 'ADMIN', permissions: [] };
      const summary = await service.getEmployeeSummary(admin, 'emp-1');

      expect(prisma.defectDossier.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            responsibleUserId: 'user-emp-1',
            attributionStatus: 'CONFIRMED',
            hasEvidence: true,
          }),
        }),
      );
      expect(summary.workloadAndQuality.availability).toBe('OK');
      expect(summary.workloadAndQuality.data).toEqual({
        sessionsCount: 2,
        durationMinutes: 215,
        acceptedCount: 18,
        confirmedDefectsCount: 1,
        confirmedDefectsReworkMinutes: 40,
        stationsWorked: ['CNC', 'CUTTING'],
      });
      expect(summary.assignedTools).toHaveLength(1);
      expect(summary.assignedTools[0].code).toBe('CNC-02');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ۲) پل گردش تأیید مرخصی
  // ══════════════════════════════════════════════════════════════════════════

  describe('submitLeaveWithWorkflow & decideLeaveWorkflow', () => {
    it('مرخصی بلندمدت را در وضعیت PENDING ثبت کرده و ۱:۱ به AdminRequest متصل می‌کند', async () => {
      const { prisma, officeAutomation, events, service } = buildMocks();
      prisma.employee.findFirst.mockResolvedValue(baseEmployee);
      prisma.employeeLeave.findMany.mockResolvedValue([]);
      prisma.employeeLeave.create.mockResolvedValue({
        id: 'leave-1',
        employeeId: 'emp-1',
        leaveType: 'DAILY',
        startDate: new Date('2026-05-01T00:00:00.000Z'),
        endDate: new Date('2026-05-06T23:59:59.999Z'),
        hours: 0,
        days: 6,
        isLongTerm: true,
        status: 'PENDING',
        adminRequestId: null,
      });
      officeAutomation.createRequest.mockResolvedValue({
        id: 'req-leave-1',
        requestNumber: 'REQ-1405-0010',
        status: 'PENDING',
      });
      prisma.employeeLeave.update.mockResolvedValue({
        id: 'leave-1',
        employeeId: 'emp-1',
        status: 'PENDING',
        days: 6,
        isLongTerm: true,
        adminRequestId: 'req-leave-1',
      });

      const selfActor: HrSummaryActor = {
        userId: 'user-emp-1',
        role: 'STAFF',
        permissions: [],
      };

      const res = await service.submitLeaveWithWorkflow(selfActor, {
        leaveType: 'DAILY',
        startDate: '2026-05-01',
        endDate: '2026-05-06',
        reason: 'سفر خانوادگی',
        idempotencyKey: 'idem-leave-1',
      });

      expect(prisma.employeeLeave.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            days: 6,
            isLongTerm: true,
            status: 'PENDING',
          }),
        }),
      );
      expect(officeAutomation.createRequest).toHaveBeenCalledWith(
        selfActor,
        expect.objectContaining({
          category: 'HR_LEAVE',
          sourceType: 'employee_leave',
          sourceId: 'leave-1',
          subjectEmployeeId: 'emp-1',
          idempotencyKey: 'idem-leave-1',
        }),
      );
      expect(res.leave?.adminRequestId).toBe('req-leave-1');
      expect(res.deduplicated).toBe(false);
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'HR_LEAVE_SUBMITTED',
            entity: 'EmployeeLeave',
            entityId: 'leave-1',
          }),
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'hr.leave.changed', employeeId: 'emp-1' }),
      );
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'office.changed', requestId: 'req-leave-1' }),
      );
    });

    it('در گردش چندمرحله‌ای، مرحلهٔ میانی (IN_REVIEW) وضعیت EmployeeLeave را تغییر نمی‌دهد و فقط در APPROVED نهایی می‌کند', async () => {
      const { prisma, officeAutomation, events, service } = buildMocks();
      const pendingLeave = {
        id: 'leave-2',
        employeeId: 'emp-1',
        leaveType: 'DAILY',
        startDate: new Date('2026-05-10T00:00:00.000Z'),
        endDate: new Date('2026-05-11T23:59:59.999Z'),
        hours: 0,
        days: 2,
        status: 'PENDING',
        adminRequestId: 'req-leave-2',
        employee: baseEmployee,
      };
      prisma.employeeLeave.findUnique.mockResolvedValue(pendingLeave);
      prisma.employeeLeave.findMany.mockResolvedValue([]);

      // مرحله ۱ -> IN_REVIEW
      officeAutomation.decideRequest.mockResolvedValueOnce({
        id: 'req-leave-2',
        status: 'IN_REVIEW',
        currentStepOrder: 2,
        version: 2,
      });

      const supActor: HrSummaryActor = { userId: 'user-sup-1', role: 'STAFF', permissions: [] };
      const step1Res = await service.decideLeaveWorkflow(supActor, 'leave-2', {
        action: 'APPROVE',
        expectedVersion: 1,
      });

      expect(step1Res.finalized).toBe(false);
      expect(prisma.employeeLeave.updateMany).not.toHaveBeenCalled();
      expect(events.broadcast).not.toHaveBeenCalled();

      // مرحله ۲ -> APPROVED نهایی
      officeAutomation.decideRequest.mockResolvedValueOnce({
        id: 'req-leave-2',
        status: 'APPROVED',
        currentStepOrder: 2,
        version: 3,
      });
      prisma.employeeLeave.findUnique
        .mockResolvedValueOnce(pendingLeave)
        .mockResolvedValueOnce({ ...pendingLeave, status: 'APPROVED' });

      const mgrActor: HrSummaryActor = { userId: 'user-mgr-1', role: 'MANAGER', permissions: [] };
      const step2Res = await service.decideLeaveWorkflow(mgrActor, 'leave-2', {
        action: 'APPROVE',
        comment: 'موافقت شد',
        expectedVersion: 2,
      });

      expect(step2Res.finalized).toBe(true);
      expect(step2Res.leave.status).toBe('APPROVED');
      expect(prisma.employeeLeave.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'leave-2', status: 'PENDING' },
          data: expect.objectContaining({ status: 'APPROVED' }),
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'hr.leave.changed', employeeId: 'emp-1' }),
      );
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'office.changed', requestId: 'req-leave-2' }),
      );
    });

    it('مرخصی ساعتی بیشتر از سقف مجاز روزانه و مرخصی هم‌پوشان را رد می‌کند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findFirst.mockResolvedValue(baseEmployee);
      const selfActor: HrSummaryActor = { userId: 'user-emp-1', role: 'STAFF', permissions: [] };

      await expect(
        service.submitLeaveWithWorkflow(selfActor, {
          leaveType: 'HOURLY',
          startDate: '2026-05-10',
          endDate: '2026-05-10',
          hours: 5, // سقف پیش‌فرض ۴ ساعت است
        }),
      ).rejects.toThrow(BadRequestException);

      // تست هم‌پوشانی
      prisma.employeeLeave.findMany.mockResolvedValue([
        {
          id: 'existing-1',
          leaveType: 'DAILY',
          hours: 0,
          startDate: new Date('2026-05-12T00:00:00.000Z'),
          endDate: new Date('2026-05-14T23:59:59.999Z'),
        },
      ]);

      await expect(
        service.submitLeaveWithWorkflow(selfActor, {
          leaveType: 'DAILY',
          startDate: '2026-05-13',
          endDate: '2026-05-15',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ارسال تکراری با idempotencyKey را بدون دوگانه‌شماری deduplicate می‌کند و خطای ۴۰۹ نسخهٔ قدیمی را عبور می‌دهد', async () => {
      const { prisma, officeAutomation, service } = buildMocks();
      const selfActor: HrSummaryActor = { userId: 'user-emp-1', role: 'STAFF', permissions: [] };

      prisma.adminRequest.findUnique.mockResolvedValueOnce({
        id: 'req-existing-1',
        requesterUserId: 'user-emp-1',
        sourceId: 'leave-existing-1',
        status: 'PENDING',
      });
      prisma.employeeLeave.findUnique.mockResolvedValueOnce({
        id: 'leave-existing-1',
        status: 'PENDING',
        adminRequestId: 'req-existing-1',
      });

      const dedup = await service.submitLeaveWithWorkflow(selfActor, {
        leaveType: 'DAILY',
        startDate: '2026-05-01',
        endDate: '2026-05-02',
        idempotencyKey: 'idem-same-key',
      });
      expect(dedup.deduplicated).toBe(true);
      expect(dedup.leave?.id).toBe('leave-existing-1');
      expect(prisma.employeeLeave.create).not.toHaveBeenCalled();

      // خطای هم‌زمانی expectedVersion از OfficeAutomationService
      prisma.employeeLeave.findUnique.mockResolvedValueOnce({
        id: 'leave-race',
        employeeId: 'emp-1',
        leaveType: 'DAILY',
        startDate: new Date('2026-05-01T00:00:00.000Z'),
        endDate: new Date('2026-05-02T23:59:59.999Z'),
        hours: 0,
        days: 2,
        status: 'PENDING',
        adminRequestId: 'req-race',
        employee: baseEmployee,
      });
      prisma.employeeLeave.findMany.mockResolvedValueOnce([]);
      officeAutomation.decideRequest.mockRejectedValueOnce(
        new ConflictException('نسخه تغییر کرده است'),
      );

      await expect(
        service.decideLeaveWorkflow(
          { userId: 'user-mgr-1', role: 'MANAGER', permissions: [] },
          'leave-race',
          { action: 'APPROVE', expectedVersion: 1 },
        ),
      ).rejects.toThrow(ConflictException);
      expect(prisma.employeeLeave.updateMany).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ۳) پل گردش تأیید مساعده و جداسازی کامل پرداخت واقعی (APPROVED ≠ PAID)
  // ══════════════════════════════════════════════════════════════════════════

  describe('submitAdvanceWithWorkflow, decideAdvanceWorkflow & markAdvancePaid', () => {
    it('حتی برای کاربر دارای hr:view مساعده را در وضعیت PENDING ثبت می‌کند (رفع باگ تأیید خودکار)', async () => {
      const { prisma, officeAutomation, service } = buildMocks();
      prisma.employee.findFirst.mockResolvedValue(baseEmployee);
      prisma.salaryAdvance.create.mockResolvedValue({
        id: 'adv-1',
        employeeId: 'emp-1',
        amount: 20_000_000,
        periodYear: 1405,
        periodMonth: 2,
        status: 'PENDING',
        approvedById: null,
        approvedAt: null,
        paidDate: null,
        paidById: null,
      });
      officeAutomation.createRequest.mockResolvedValue({
        id: 'req-adv-1',
        requestNumber: 'REQ-1405-0021',
        status: 'PENDING',
      });
      prisma.salaryAdvance.update.mockResolvedValue({
        id: 'adv-1',
        employeeId: 'emp-1',
        amount: 20_000_000,
        status: 'PENDING',
        adminRequestId: 'req-adv-1',
      });

      const hrViewSelf: HrSummaryActor = {
        userId: 'user-emp-1',
        role: 'STAFF',
        permissions: ['hr:view'],
      };

      const res = await service.submitAdvanceWithWorkflow(hrViewSelf, {
        amount: 20_000_000,
        periodYear: 1405,
        periodMonth: 2,
        reason: 'هزینه درمانی',
      });

      expect(prisma.salaryAdvance.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'PENDING',
            approvedById: null,
            approvedAt: null,
            paidDate: null,
            paidById: null,
          }),
        }),
      );
      expect(officeAutomation.createRequest).toHaveBeenCalledWith(
        hrViewSelf,
        expect.objectContaining({
          category: 'HR_ADVANCE',
          sourceType: 'salary_advance',
          sourceId: 'adv-1',
        }),
      );
      expect(res.advance?.status).toBe('PENDING');
      expect(res.advance?.adminRequestId).toBe('req-adv-1');
    });

    it('decideAdvanceWorkflow مساعده را فقط به APPROVED می‌برد و هرگز PAID یا paidDate تنظیم نمی‌کند', async () => {
      const { prisma, officeAutomation, service } = buildMocks();
      const pendingAdv = {
        id: 'adv-2',
        employeeId: 'emp-1',
        amount: 15_000_000,
        status: 'PENDING',
        adminRequestId: 'req-adv-2',
        employee: baseEmployee,
      };
      prisma.salaryAdvance.findUnique
        .mockResolvedValueOnce(pendingAdv)
        .mockResolvedValueOnce({ ...pendingAdv, status: 'APPROVED', paidDate: null });
      officeAutomation.decideRequest.mockResolvedValue({
        id: 'req-adv-2',
        status: 'APPROVED',
        version: 2,
      });

      const mgr: HrSummaryActor = { userId: 'user-mgr-1', role: 'MANAGER', permissions: [] };
      const res = await service.decideAdvanceWorkflow(mgr, 'adv-2', {
        action: 'APPROVE',
        expectedVersion: 1,
      });

      expect(res.advance.status).toBe('APPROVED');
      expect(res.advance.paidDate).toBeNull();
      const updateCall = prisma.salaryAdvance.updateMany.mock.calls[0][0];
      expect(updateCall.data.status).toBe('APPROVED');
      expect(updateCall.data.paidDate).toBeUndefined();
      expect(updateCall.data.paidById).toBeUndefined();
    });

    it('markAdvancePaid مجوز پرداخت خزانه می‌خواهد، عبور مستقیم PENDING->PAID را مسدود می‌کند و APPROVED->PAID را ثبت می‌کند', async () => {
      const { prisma, events, service } = buildMocks();

      // کاربر فاقد مجوز خزانه/مدیریت HR
      const noPayActor: HrSummaryActor = {
        userId: 'u-view',
        role: 'STAFF',
        permissions: ['hr:view', 'hr:payroll'],
      };
      await expect(service.markAdvancePaid(noPayActor, 'adv-3')).rejects.toThrow(
        ForbiddenException,
      );

      // کاربر دارای مجوز پرداخت حقوق خزانه
      const treasuryPayer: HrSummaryActor = {
        userId: 'treasury-1',
        role: 'STAFF',
        permissions: ['treasury:payroll_pay'],
      };

      // تلاش برای پرداخت مستقیم از PENDING -> مسدود!
      prisma.salaryAdvance.findUnique.mockResolvedValueOnce({
        id: 'adv-pending',
        employeeId: 'emp-1',
        status: 'PENDING',
      });
      await expect(
        service.markAdvancePaid(treasuryPayer, 'adv-pending'),
      ).rejects.toThrow(BadRequestException);

      // تلاش برای پرداخت دوباره مساعده PAID -> ConflictException!
      prisma.salaryAdvance.findUnique.mockResolvedValueOnce({
        id: 'adv-already-paid',
        employeeId: 'emp-1',
        status: 'PAID',
      });
      await expect(
        service.markAdvancePaid(treasuryPayer, 'adv-already-paid'),
      ).rejects.toThrow(ConflictException);

      Object.assign(prisma, {
        treasuryAccount:{findUnique:jest.fn().mockResolvedValue({isActive:true,type:'BANK'}),updateMany:jest.fn().mockResolvedValue({count:1})},
        voucher:{create:jest.fn().mockResolvedValue({id:'voucher'})},
        treasuryTransaction:{create:jest.fn()},
      });
      // پرداخت معتبر از APPROVED -> PAID
      prisma.salaryAdvance.findUnique
        .mockResolvedValueOnce({
          id: 'adv-ok', amount: 10000,
          employeeId: 'emp-1',
          status: 'APPROVED',
          paymentMethod: 'TRANSFER',
          trackingCode: null,
          managerNotes: null,
        })
        .mockResolvedValueOnce({
          id: 'adv-ok',
          employeeId: 'emp-1',
          status: 'PAID',
          paidById: 'treasury-1',
          trackingCode: 'TRK-9988',
          paymentMethod: 'TRANSFER',
        });

      const paid = await service.markAdvancePaid(treasuryPayer, 'adv-ok', {
        treasuryAccountId:'bank',
        paidDate: '2026-05-15',
        trackingCode: 'TRK-9988',
        paymentMethod: 'TRANSFER',
      });

      expect(paid.status).toBe('PAID');
      expect(paid.paidById).toBe('treasury-1');
      expect(paid.trackingCode).toBe('TRK-9988');
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'HR_ADVANCE_PAID',
            entity: 'SalaryAdvance',
            entityId: 'adv-ok',
          }),
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'hr.advance.changed', employeeId: 'emp-1' }),
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ۴) حضور و غیاب و سوابق پرونده
  // ══════════════════════════════════════════════════════════════════════════

  describe('Attendance & Profile Records', () => {
    it('upsertAttendance مجوز مدیریت/تأیید HR می‌خواهد و workedMinutes را از ورود/خروج محاسبه می‌کند', async () => {
      const { prisma, service } = buildMocks();
      const unauthorized: HrSummaryActor = {
        userId: 'u-1',
        role: 'STAFF',
        permissions: ['hr:view'],
      };
      await expect(
        service.upsertAttendance(unauthorized, {
          employeeId: 'emp-1',
          workDate: '2026-05-10',
          status: 'PRESENT',
        }),
      ).rejects.toThrow(ForbiddenException);

      const hrApprover: HrSummaryActor = {
        userId: 'hr-app-1',
        role: 'STAFF',
        permissions: ['hr:approve'],
      };
      prisma.employee.findUnique.mockResolvedValue({ id: 'emp-1' });
      prisma.employeeAttendance.upsert.mockResolvedValue({
        id: 'att-1',
        employeeId: 'emp-1',
        status: 'PRESENT',
        workedMinutes: 510,
      });

      const rec = await service.upsertAttendance(hrApprover, {
        employeeId: 'emp-1',
        workDate: '2026-05-10',
        status: 'PRESENT',
        checkInAt: '2026-05-10T07:30:00.000Z',
        checkOutAt: '2026-05-10T16:00:00.000Z',
      });

      expect(rec.workedMinutes).toBe(510);
      expect(prisma.employeeAttendance.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            workedMinutes: 510,
            recordedById: 'hr-app-1',
          }),
        }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'HR_ATTENDANCE_UPSERTED',
            entity: 'EmployeeAttendance',
          }),
        }),
      );
    });

    it('listAttendance مجوز خواندن (مدیر واحد) را بررسی کرده و در نبود رکورد MISSING_DATA برمی‌گرداند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);
      prisma.employeeAttendance.findMany.mockResolvedValue([]);

      await expect(
        service.listAttendance(
          { userId: 'outsider', role: 'STAFF', permissions: [] },
          'emp-1',
        ),
      ).rejects.toThrow(ForbiddenException);

      const deptMgr: HrSummaryActor = {
        userId: 'user-mgr-1',
        role: 'STAFF',
        permissions: [],
      };
      const res = await service.listAttendance(
        deptMgr,
        'emp-1',
        '2026-04-01',
        '2026-04-30',
      );
      expect(res.availability).toBe('MISSING_DATA');
      expect(res.items).toEqual([]);
      expect(res.missingReason).toBe(
        'رکورد حضور و غیاب رسمی در این بازه ثبت نشده است.',
      );
    });

    it('listAllAttendance رکوردهای روزانه یا بازه‌ای را با فیلتر واحد برمی‌گرداند', async () => {
      const { prisma, service } = buildMocks();
      prisma.employeeAttendance.findMany.mockResolvedValue([
        {
          id: 'att-1',
          employeeId: 'emp-1',
          status: 'PRESENT',
          workDate: new Date('2026-05-10T00:00:00.000Z'),
        },
      ]);

      const res = await service.listAllAttendance({
        date: '2026-05-10',
        departmentId: 'dept-1',
      });

      expect(res.total).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(prisma.employeeAttendance.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            employee: { departmentId: 'dept-1' },
            workDate: expect.objectContaining({
              gte: expect.any(Date),
              lte: expect.any(Date),
            }),
          }),
          orderBy: { workDate: 'desc' },
        }),
      );
    });

    it('createProfileRecord و deleteProfileRecord رکوردهای محرمانه را به hr:manage/ADMIN محدود می‌کنند', async () => {
      const { prisma, service } = buildMocks();
      const approverOnly: HrSummaryActor = {
        userId: 'hr-app-1',
        role: 'STAFF',
        permissions: ['hr:approve'],
      };

      // hr:approve نمی‌تواند رکورد محرمانه ثبت کند
      await expect(
        service.createProfileRecord(approverOnly, 'emp-1', {
          kind: 'NOTE',
          title: 'یادداشت حساس',
          isConfidential: true,
        }),
      ).rejects.toThrow(ForbiddenException);

      // اما hr:manage می‌تواند
      const hrManager: HrSummaryActor = {
        userId: 'hr-mgr-1',
        role: 'STAFF',
        permissions: ['hr:manage'],
      };
      prisma.employee.findUnique.mockResolvedValue({ id: 'emp-1' });
      prisma.employeeProfileRecord.create.mockResolvedValue({
        id: 'rec-1',
        employeeId: 'emp-1',
        kind: 'SKILL',
        title: 'اپراتوری پیشرفته CNC',
        isConfidential: false,
      });

      const created = await service.createProfileRecord(hrManager, 'emp-1', {
        kind: 'SKILL',
        title: 'اپراتوری پیشرفته CNC',
        stationCode: 'CNC',
        level: 'EXPERT',
      });
      expect(created.id).toBe('rec-1');

      // حذف رکورد ناموجود -> NotFoundException
      prisma.employeeProfileRecord.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.deleteProfileRecord(hrManager, 'missing-rec'),
      ).rejects.toThrow(NotFoundException);

      // حذف معتبر با ثبت AuditLog
      prisma.employeeProfileRecord.findUnique.mockResolvedValueOnce({
        id: 'rec-1',
        employeeId: 'emp-1',
        kind: 'SKILL',
        title: 'اپراتوری پیشرفته CNC',
        isConfidential: false,
      });
      const del = await service.deleteProfileRecord(hrManager, 'rec-1');
      expect(del).toEqual({ deleted: true, id: 'rec-1' });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'HR_PROFILE_RECORD_DELETED',
            entityId: 'rec-1',
          }),
        }),
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ۵) اعتبارسنجی DTOها
  // ══════════════════════════════════════════════════════════════════════════

  describe('Phase 6 DTO validation', () => {
    it('ورودی‌های نامعتبر حضور و غیاب، تصمیم گردش‌کار و مبلغ مساعده را رد می‌کند', async () => {
      const badAtt = plainToInstance(UpsertAttendanceDto, {
        employeeId: 'emp-1',
        workDate: 'not-a-date',
        status: 'INVALID_STATUS',
      });
      const attErrors = await validate(badAtt);
      expect(attErrors.length).toBeGreaterThanOrEqual(2);

      const badDecision = plainToInstance(DecideHrWorkflowDto, {
        action: 'MARK_PAID',
      });
      const decErrors = await validate(badDecision);
      expect(decErrors.length).toBeGreaterThanOrEqual(1);

      const badAdv = plainToInstance(SubmitAdvanceWithWorkflowDto, {
        amount: 0,
        periodYear: 1405,
        periodMonth: 13,
      });
      const advErrors = await validate(badAdv);
      expect(advErrors.length).toBeGreaterThanOrEqual(2);

      const goodRec = plainToInstance(CreateProfileRecordDto, {
        kind: 'TRAINING',
        title: 'دوره ایمنی کارگاه چوب',
        level: 'INTERMEDIATE',
      });
      const recErrors = await validate(goodRec);
      expect(recErrors).toHaveLength(0);
    });
  });

  describe('Concurrency P2002 idempotency deduplication', () => {
    it('returns deduplicated winning leave/advance cleanly instead of 500 when concurrent call hits P2002 on adminRequestId', async () => {
      const { prisma, officeAutomation, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);
      prisma.employee.findFirst.mockResolvedValue(baseEmployee);
      const actor: HrSummaryActor = { userId: 'user-emp-1', role: 'STAFF', permissions: [] };

      // Leave P2002 race
      prisma.employeeLeave.create.mockResolvedValueOnce({ id: 'leave-loser', status: 'PENDING' });
      officeAutomation.createRequest.mockResolvedValueOnce({
        id: 'req-winner',
        requesterUserId: 'user-emp-1',
        sourceId: 'leave-loser',
      });
      prisma.employeeLeave.update.mockRejectedValueOnce({ code: 'P2002', message: 'Unique constraint failed' });
      prisma.adminRequest.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'req-winner',
          requesterUserId: 'user-emp-1',
          sourceId: 'leave-winner',
        });
      prisma.employeeLeave.findUnique.mockResolvedValueOnce({ id: 'leave-winner', status: 'PENDING' });

      const leaveRes = await service.submitLeaveWithWorkflow(actor, {
        leaveType: 'HOURLY',
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        hours: 2,
        idempotencyKey: 'idem-race-leave-1',
      });
      expect(leaveRes.deduplicated).toBe(true);
      expect(leaveRes.leave?.id).toBe('leave-winner');
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.employeeLeave.delete).not.toHaveBeenCalled();

      // Advance deduplicated via officeAutomation returning winning sourceId
      prisma.salaryAdvance.create.mockResolvedValueOnce({ id: 'adv-loser', status: 'PENDING' });
      prisma.adminRequest.findUnique.mockResolvedValueOnce(null);
      officeAutomation.createRequest.mockResolvedValueOnce({
        id: 'req-adv-win',
        requesterUserId: 'user-emp-1',
        sourceId: 'adv-winner',
      });
      prisma.salaryAdvance.findUnique.mockResolvedValueOnce({ id: 'adv-winner', status: 'PENDING' });

      const advRes = await service.submitAdvanceWithWorkflow(actor, {
        amount: 2_000_000,
        periodYear: 1405,
        periodMonth: 3,
        idempotencyKey: 'idem-race-adv-1',
      });
      expect(advRes.deduplicated).toBe(true);
      expect(advRes.advance?.id).toBe('adv-winner');
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.salaryAdvance.delete).not.toHaveBeenCalled();
    });

    it('retries update cleanly on P2002 race inside upsertAttendance', async () => {
      const { prisma, service } = buildMocks();
      prisma.employee.findUnique.mockResolvedValue(baseEmployee);
      const hrMgr: HrSummaryActor = { userId: 'mgr-1', role: 'MANAGER', permissions: ['hr:manage'] };
      prisma.employeeAttendance.upsert.mockRejectedValueOnce({ code: 'P2002' });
      (prisma.employeeAttendance as any).update = jest
        .fn()
        .mockResolvedValue({ id: 'att-1', status: 'PRESENT' });

      const res = await service.upsertAttendance(hrMgr, {
        employeeId: 'emp-1',
        workDate: '2026-06-01',
        status: 'PRESENT',
      });
      expect(res.id).toBe('att-1');
      expect((prisma.employeeAttendance as any).update).toHaveBeenCalledTimes(1);
    });

    it('06.05-F08 & F11 unit: blocks locked payroll period/slip in submitAdvanceWithWorkflow & markAdvancePaid, rejects fractional Rial, and replays matching idempotencyKey on pay', async () => {
      const { prisma, service } = buildMocks();
      prisma.payrollPeriod = { findUnique: jest.fn().mockResolvedValue(null) };
      prisma.payrollSlip = { findFirst: jest.fn().mockResolvedValue(null) };
      prisma.auditLog.findFirst = jest.fn().mockResolvedValue(null);
      prisma.employee.findFirst.mockResolvedValue(baseEmployee);

      const workerActor: HrSummaryActor = {
        userId: 'user-emp-1',
        role: 'STAFF',
      };
      const treasuryActor: HrSummaryActor = {
        userId: 'user-treasury-1',
        role: 'MANAGER',
        permissions: ['treasury:payroll_pay'],
      };

      // 1. Fractional Rial rejected
      await expect(
        service.submitAdvanceWithWorkflow(workerActor, {
          amount: 1_000_000.25,
          periodYear: 1405,
          periodMonth: 8,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      // 2. Locked PayrollPeriod blocks submitAdvanceWithWorkflow
      prisma.payrollPeriod.findUnique.mockResolvedValueOnce({
        id: 'per-8',
        status: 'FINALIZED',
      });
      await expect(
        service.submitAdvanceWithWorkflow(workerActor, {
          amount: 5_000_000,
          periodYear: 1405,
          periodMonth: 8,
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      // 3. PAID PayrollSlip blocks markAdvancePaid
      prisma.salaryAdvance.findUnique.mockResolvedValueOnce({
        id: 'adv-lock-1',
        employeeId: 'emp-1',
        periodYear: 1405,
        periodMonth: 8,
        status: 'APPROVED',
        employee: { userId: 'user-emp-1' },
      });
      prisma.payrollPeriod.findUnique.mockResolvedValueOnce({
        id: 'per-8',
        status: 'CALCULATED',
      });
      prisma.payrollSlip.findFirst.mockResolvedValueOnce({
        id: 'slip-8',
        status: 'PAID',
      });
      await expect(
        service.markAdvancePaid(treasuryActor, 'adv-lock-1', {
          trackingCode: 'T-LOCK',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      // 4. Replay on already PAID advance with matching idempotencyKey returns deduplicated=true
      prisma.salaryAdvance.findUnique.mockResolvedValueOnce({
        id: 'adv-paid-1',
        employeeId: 'emp-1',
        periodYear: 1405,
        periodMonth: 9,
        status: 'PAID',
        paidById: 'user-treasury-1',
        employee: { userId: 'user-emp-1' },
      });
      prisma.auditLog.findFirst.mockResolvedValueOnce({
        userId: 'user-treasury-1',
        newData: { idempotencyKey: 'pay-key-1' },
      });
      const replayed = await service.markAdvancePaid(
        treasuryActor,
        'adv-paid-1',
        { idempotencyKey: 'pay-key-1' },
      );
      expect(replayed.deduplicated).toBe(true);
      expect(replayed.status).toBe('PAID');
    });
  });
});
