import { DefectDossierService } from './wood-industry/defect-dossier.service';
import { QualityKpiService } from './wood-industry/quality-kpi.service';
import { ManagerUnifiedService } from './dashboard/manager-unified.service';
import { PrismaService } from './prisma/prisma.service';

describe('Stage 5D — Defect summary aggregation & Availability clipping (STAB-65, STAB-66)', () => {
  describe('STAB-65: DefectDossierService.listDefects full-dataset summary excluding DISMISSED', () => {
    function matchesWhere(row: Record<string, any>, where: Record<string, any> | undefined): boolean {
      if (!where) return true;
      for (const [key, cond] of Object.entries(where)) {
        if (key === 'AND' && Array.isArray(cond)) {
          if (!cond.every((sub) => matchesWhere(row, sub))) return false;
          continue;
        }
        if (key === 'OR' && Array.isArray(cond)) {
          if (!cond.some((sub) => matchesWhere(row, sub))) return false;
          continue;
        }
        if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
          if ('not' in cond && row[key] === cond.not) return false;
          if ('in' in cond && Array.isArray(cond.in) && !cond.in.includes(row[key])) return false;
          continue;
        }
        if (row[key] !== cond) return false;
      }
      return true;
    }

    function createStatefulPrisma(rows: Array<Record<string, any>>) {
      return {
        user: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        defectDossier: {
          findMany: jest.fn().mockImplementation(async ({ where, take = 50, skip = 0 }: any = {}) => {
            const matched = rows.filter((r) => matchesWhere(r, where));
            return matched.slice(skip, skip + take);
          }),
          count: jest.fn().mockImplementation(async ({ where }: any = {}) => {
            return rows.filter((r) => matchesWhere(r, where)).length;
          }),
          aggregate: jest.fn().mockImplementation(async ({ where, _sum }: any = {}) => {
            const matched = rows.filter((r) => matchesWhere(r, where));
            const sumTotal = _sum?.totalDefectCost
              ? matched.reduce((acc, r) => acc + Number(r.totalDefectCost ?? 0), 0)
              : null;
            return { _sum: { totalDefectCost: sumTotal } };
          }),
        },
      } as any;
    }

    const baseRow = {
      productionOrderId: 'ord-1',
      partId: null,
      discoveryStationCode: 'ASSEMBLY',
      originStationCode: 'CUTTING',
      reporterUserId: 'u-rep',
      executorUserId: 'u-exec',
      reviewerUserId: null,
      responsibleUserId: null,
      collaboratorUserIds: [],
      reporter: { id: 'u-rep', fullName: 'گزارش‌دهنده', username: 'rep', role: 'STAFF' },
      executor: { id: 'u-exec', fullName: 'مجری', username: 'exec', role: 'STAFF' },
      reviewer: null,
      responsible: null,
      productionOrder: { id: 'ord-1', code: 'MO-1405-001', customerName: 'مشتری', projectTitle: 'پروژه', status: 'IN_PROGRESS', currentStage: 'ASSM' },
      part: null,
      events: [],
      createdAt: new Date('2026-04-15T08:00:00.000Z'),
    };

    const dataset = [
      {
        ...baseRow,
        id: 'd1',
        dossierNumber: 'DEF-1405-0001',
        status: 'REPORTED',
        attributionStatus: 'UNCONFIRMED',
        totalDefectCost: 500_000,
      },
      {
        ...baseRow,
        id: 'd2',
        dossierNumber: 'DEF-1405-0002',
        status: 'DISMISSED',
        attributionStatus: 'CONFIRMED',
        totalDefectCost: 9_000_000,
      },
      {
        ...baseRow,
        id: 'd3',
        dossierNumber: 'DEF-1405-0003',
        status: 'RESOLVED',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        totalDefectCost: 300_000,
      },
    ];

    it('computes summary across all matching rows rather than current page and excludes DISMISSED records', async () => {
      const prisma = createStatefulPrisma(dataset);
      const service = new DefectDossierService(prisma);

      const res = await service.listDefects(
        { userId: 'mgr-1', role: 'MANAGER' },
        { limit: 1, offset: 0 },
      );

      expect(res.items).toHaveLength(1);
      expect(res.total).toBe(3);
      expect(res.summary.totalCost).toBe(800_000);
      expect(res.summary.openCount).toBe(1);
      expect(res.summary.confirmedAttributionCount).toBe(0);
      expect(res.summary.noIndividualFaultCount).toBe(1);
    });

    it('keeps caller status=DISMISSED filter in items while excluding DISMISSED from summary totals/counts', async () => {
      const prisma = createStatefulPrisma(dataset);
      const service = new DefectDossierService(prisma);

      const res = await service.listDefects(
        { userId: 'mgr-1', role: 'MANAGER' },
        { status: 'DISMISSED', limit: 10, offset: 0 },
      );

      expect(res.items).toHaveLength(1);
      expect(res.items[0].id).toBe('d2');
      expect(res.summary.totalCost).toBe(0);
      expect(res.summary.openCount).toBe(0);
      expect(res.summary.confirmedAttributionCount).toBe(0);
      expect(res.summary.noIndividualFaultCount).toBe(0);
    });
  });

  describe('STAB-66: ManagerUnifiedService clips multi-day approved leaves to requested [from, to] range', () => {
    function makeUnifiedPrisma() {
      return {
        notificationBulletin: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        notificationBulletinRecipient: { findMany: jest.fn().mockResolvedValue([]) },
        adminRequest: { findMany: jest.fn().mockResolvedValue([]) },
        adminRequestStep: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        correspondence: { findMany: jest.fn().mockResolvedValue([]) },
        correspondenceReferral: { count: jest.fn().mockResolvedValue(0) },
        employeeLeave: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        salaryAdvance: { count: jest.fn().mockResolvedValue(0), aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }) },
        defectDossier: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        stationHandoverLog: { findMany: jest.fn().mockResolvedValue([]) },
        productionOrder: { count: jest.fn().mockResolvedValue(0) },
        installationOrder: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
        stationShiftHandover: { findMany: jest.fn().mockResolvedValue([]) },
        appointment: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      };
    }

    it('counts 1 day on a 1-day range and 3 days on a 3-day range for a 10-day approved leave, without leaking medical fields', async () => {
      const prisma = makeUnifiedPrisma();
      const tenDayLeave = {
        id: 'leave-10',
        status: 'APPROVED',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2026-04-10T23:59:59.999Z'),
        days: 10,
        hours: 0,
        employee: {
          departmentId: 'd-cut',
          department: { id: 'd-cut', name: 'واحد برش' },
        },
      };
      prisma.employeeLeave.findMany.mockResolvedValue([tenDayLeave]);

      const typedPrisma = prisma as unknown as PrismaService;
      const service = new ManagerUnifiedService(typedPrisma, new QualityKpiService(typedPrisma));
      const actor = { userId: 'mgr-1', role: 'MANAGER' as const, permissions: ['hr:view', 'reports:view'] };

      const oneDayReport = await service.getUnifiedOperationalReport(actor, {
        from: '2026-04-05T00:00:00.000Z',
        to: '2026-04-05T23:59:59.999Z',
      });
      expect(oneDayReport.workforceAvailability).toEqual({
        availability: 'OK',
        totalApprovedLeavesCount: 1,
        totalLeaveDays: 1,
        totalLeaveHours: 0,
        byDepartment: [
          {
            departmentId: 'd-cut',
            departmentName: 'واحد برش',
            approvedLeavesCount: 1,
            totalDays: 1,
            totalHours: 0,
          },
        ],
      });

      const threeDayReport = await service.getUnifiedOperationalReport(actor, {
        from: '2026-04-05T00:00:00.000Z',
        to: '2026-04-07T23:59:59.999Z',
      });
      expect(threeDayReport.workforceAvailability).toMatchObject({
        availability: 'OK',
        totalLeaveDays: 3,
      });

      const selectArg = prisma.employeeLeave.findMany.mock.calls[0][0].select;
      expect(selectArg.startDate).toBe(true);
      expect(selectArg.endDate).toBe(true);
      expect(selectArg.medicalCertUrl).toBeUndefined();
      expect(selectArg.reason).toBeUndefined();
      expect(selectArg.leaveType).toBeUndefined();
    });

    it('preserves fractional half-day leave duration when leave is fully inside the range', async () => {
      const prisma = makeUnifiedPrisma();
      prisma.employeeLeave.findMany.mockResolvedValue([
        {
          id: 'leave-half',
          status: 'APPROVED',
          startDate: new Date('2026-04-05T08:00:00.000Z'),
          endDate: new Date('2026-04-05T12:00:00.000Z'),
          days: 0.5,
          hours: 4,
          employee: {
            departmentId: 'd-edge',
            department: { id: 'd-edge', name: 'نوارکاری' },
          },
        },
      ]);

      const typedPrisma = prisma as unknown as PrismaService;
      const service = new ManagerUnifiedService(typedPrisma, new QualityKpiService(typedPrisma));
      const report = await service.getUnifiedOperationalReport(
        { userId: 'mgr-1', role: 'MANAGER', permissions: ['hr:view'] },
        { from: '2026-04-01T00:00:00.000Z', to: '2026-04-10T23:59:59.999Z' },
      );

      expect(report.workforceAvailability).toMatchObject({
        availability: 'OK',
        totalLeaveDays: 0.5,
        totalLeaveHours: 4,
      });
    });
  });
});
