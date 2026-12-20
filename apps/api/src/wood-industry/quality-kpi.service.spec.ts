import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { QualityKpiService } from './quality-kpi.service';

describe('QualityKpiService (Phase 8)', () => {
  const from = '2026-04-01T00:00:00.000Z';
  const to = '2026-04-30T23:59:59.999Z';
  const managerActor = {
    userId: 'mgr-1',
    role: 'MANAGER',
    permissions: [],
    fullName: 'مدیر کارگاه',
  };

  function makePrismaMock(handovers: any[], defects: any[]) {
    return {
      stationHandoverLog: {
        findMany: jest.fn(async () => [...handovers]),
      },
      defectDossier: {
        findMany: jest.fn(async () => [...defects]),
      },
      // جداول حساس HR و مالی — هرگز نباید فراخوانی شوند
      employeeLeave: { findMany: jest.fn(), count: jest.fn() },
      salaryAdvance: { findMany: jest.fn(), aggregate: jest.fn() },
      payrollSlip: { findMany: jest.fn(), aggregate: jest.fn() },
      employee: { findMany: jest.fn() },
      treasuryAccount: { findMany: jest.fn() },
      customer: { findMany: jest.fn() },
    };
  }

  it('computes transparent FPY, defect/rework/scrap rates, cost summary, and strictly filters individual attribution', async () => {
    const handovers = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `ho-a-${i + 1}`,
        productionOrderId: 'ord-1',
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        operatorUserId: 'op-a',
        operatorName: 'علی برش‌کار',
        status: 'ACCEPTED',
        createdAt: new Date(`2026-04-${String(i + 2).padStart(2, '0')}T09:00:00.000Z`),
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `ho-b-${i + 1}`,
        productionOrderId: 'ord-2',
        fromStationCode: 'EDGE',
        toStationCode: 'CNC',
        operatorUserId: 'op-b',
        operatorName: 'رضا نوارکار',
        status: 'ACCEPTED',
        createdAt: new Date(`2026-04-${String(i + 2).padStart(2, '0')}T10:00:00.000Z`),
      })),
    ];

    const defects = [
      // 1) Confirmed WITH evidence & responsible user op-a -> counts in workshop AND op-a individual KPI
      {
        id: 'def-1',
        dossierNumber: 'DEF-1405-0001',
        productionOrderId: 'ord-1',
        discoveryStationCode: 'EDGE',
        originStationCode: 'SAW',
        symptomCode: 'SAW_CHIP',
        rootCause: 'WORKMANSHIP',
        severity: 'HIGH',
        status: 'CONFIRMED',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'op-a',
        hasEvidence: true,
        disposition: 'REWORK',
        reworkMinutes: 45,
        materialScrapCost: 500_000,
        reworkLaborCost: 300_000,
        overheadCost: 200_000,
        totalDefectCost: 1_000_000,
        costCurrency: 'RIAL',
        evidenceSummary: 'عکس لب‌پریدگی لبهٔ قطعه با بارکد',
        description: 'لب‌پریدگی برش',
        createdAt: new Date('2026-04-10T11:00:00.000Z'),
        reviewedAt: new Date('2026-04-10T12:00:00.000Z'),
        resolvedAt: null,
        responsible: { id: 'op-a', fullName: 'علی برش‌کار' },
      },
      // 2) NO_INDIVIDUAL_FAULT (MACHINE) -> counts in workshop & byRootCause, EXCLUDED from op-a individual KPI!
      {
        id: 'def-2',
        dossierNumber: 'DEF-1405-0002',
        productionOrderId: 'ord-1',
        discoveryStationCode: 'EDGE',
        originStationCode: 'EDGE',
        symptomCode: 'PVC_DEFECT',
        rootCause: 'MACHINE',
        severity: 'MEDIUM',
        status: 'RESOLVED',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        responsibleUserId: 'op-b', // حتی اگر اشتباهاً ست شده باشد نباید منتسب شود
        hasEvidence: true,
        disposition: 'SCRAP_REMAKE',
        reworkMinutes: 60,
        materialScrapCost: 2_000_000,
        reworkLaborCost: 400_000,
        overheadCost: 100_000,
        totalDefectCost: 2_500_000,
        costCurrency: 'RIAL',
        evidenceSummary: 'افت دمای چسب دستگاه لبه‌چسبان',
        description: 'خرابی هیتر دستگاه',
        createdAt: new Date('2026-04-11T11:00:00.000Z'),
        reviewedAt: new Date('2026-04-11T13:00:00.000Z'),
        resolvedAt: new Date('2026-04-11T15:00:00.000Z'),
        responsible: { id: 'op-b', fullName: 'رضا نوارکار' },
      },
      // 3) Unconfirmed initial report (REPORTED / UNCONFIRMED) -> EXCLUDED from confirmed defect rate & individual KPI, visible in byRootCause!
      {
        id: 'def-3',
        dossierNumber: 'DEF-1405-0003',
        productionOrderId: 'ord-2',
        discoveryStationCode: 'CNC',
        originStationCode: 'EDGE',
        symptomCode: 'SCRATCH_WARP',
        rootCause: 'MATERIAL',
        severity: 'LOW',
        status: 'REPORTED',
        attributionStatus: 'UNCONFIRMED',
        responsibleUserId: 'op-b',
        hasEvidence: true,
        disposition: null,
        reworkMinutes: 0,
        materialScrapCost: 0,
        reworkLaborCost: 0,
        overheadCost: 0,
        totalDefectCost: 0,
        costCurrency: 'RIAL',
        evidenceSummary: null,
        description: 'گزارش اولیه خط و خش ورق',
        createdAt: new Date('2026-04-12T11:00:00.000Z'),
        reviewedAt: null,
        resolvedAt: null,
        responsible: { id: 'op-b', fullName: 'رضا نوارکار' },
      },
      // 4) Legacy/unverified defect (hasEvidence === false) -> STRICTLY EXCLUDED from individual KPI!
      {
        id: 'def-4',
        dossierNumber: 'DEF-1405-0004',
        productionOrderId: 'ord-2',
        discoveryStationCode: 'ASSM',
        originStationCode: 'SAW',
        symptomCode: 'DIMENSION_ERROR',
        rootCause: 'DESIGN',
        severity: 'MEDIUM',
        status: 'CONFIRMED',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'op-a',
        hasEvidence: false,
        disposition: 'REWORK',
        reworkMinutes: 30,
        materialScrapCost: 100_000,
        reworkLaborCost: 200_000,
        overheadCost: 50_000,
        totalDefectCost: 350_000,
        costCurrency: 'RIAL',
        evidenceSummary: null,
        description: 'سابقه قدیمی بدون عکس یا مدرک',
        createdAt: new Date('2026-04-13T11:00:00.000Z'),
        reviewedAt: new Date('2026-04-13T12:00:00.000Z'),
        resolvedAt: null,
        responsible: { id: 'op-a', fullName: 'علی برش‌کار' },
      },
      // 5) Dismissed dossier -> excluded completely
      {
        id: 'def-5',
        dossierNumber: 'DEF-1405-0005',
        productionOrderId: 'ord-2',
        discoveryStationCode: 'ASSM',
        originStationCode: 'SAW',
        symptomCode: 'OTHER',
        rootCause: 'UNKNOWN',
        severity: 'LOW',
        status: 'DISMISSED',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        responsibleUserId: null,
        hasEvidence: false,
        disposition: 'DISMISSED',
        reworkMinutes: 99,
        materialScrapCost: 9_999_999,
        reworkLaborCost: 0,
        overheadCost: 0,
        totalDefectCost: 9_999_999,
        costCurrency: 'RIAL',
        evidenceSummary: null,
        description: 'رد شده',
        createdAt: new Date('2026-04-14T11:00:00.000Z'),
        reviewedAt: new Date('2026-04-14T12:00:00.000Z'),
        resolvedAt: null,
        responsible: null,
      },
    ];

    const prisma = makePrismaMock(handovers, defects);
    const service = new QualityKpiService(prisma as any);

    const res = await service.getWorkshopQualityKpis(managerActor, { from, to });

    // Workshop denominator = 20 accepted handovers; workshop confirmed defects = def-1, def-2, def-4 (3)
    expect(res.metrics.firstPassYield).toMatchObject({
      key: 'firstPassYield',
      numerator: 17,
      denominator: 20,
      rate: 85,
      unit: 'PERCENT',
      availability: 'OK',
      scope: { from, to },
    });
    expect(res.metrics.confirmedDefectRate).toMatchObject({
      numerator: 3,
      denominator: 20,
      rate: 15,
      unit: 'PERCENT',
      availability: 'OK',
    });
    expect(res.metrics.reworkRate).toMatchObject({
      numerator: 2,
      denominator: 20,
      rate: 10,
      unit: 'PERCENT',
      availability: 'OK',
    });
    expect(res.metrics.scrapRate).toMatchObject({
      numerator: 1,
      denominator: 20,
      rate: 5,
      unit: 'PERCENT',
      availability: 'OK',
    });

    // Cost summary excludes dismissed def-5
    expect(res.costSummary).toEqual({
      materialScrapCost: 2_600_000,
      reworkLaborCost: 900_000,
      overheadCost: 350_000,
      totalDefectCost: 3_850_000,
      reworkMinutes: 135,
      dossierCount: 4,
      currency: 'RIAL',
    });
    expect(res.metrics.totalDefectCost).toMatchObject({
      numerator: 3_850_000,
      denominator: 4,
      unit: 'RIAL',
      availability: 'OK',
    });

    // Workshop byRootCause includes MACHINE, MATERIAL, DESIGN, WORKMANSHIP (all 4 non-dismissed)
    const rootCauses = res.byRootCause.map((r) => r.rootCause);
    expect(rootCauses).toEqual(
      expect.arrayContaining(['WORKMANSHIP', 'MACHINE', 'MATERIAL', 'DESIGN']),
    );
    expect(rootCauses).not.toContain('UNKNOWN');

    // Individual scorecards:
    // op-a has 10 accepted pieces, ONLY def-1 counts (def-4 excluded because hasEvidence === false!)
    const scoreA = res.operatorScorecards.find((o) => o.userId === 'op-a');
    expect(scoreA).toBeDefined();
    expect(scoreA?.acceptedPieces).toBe(10);
    expect(scoreA?.confirmedResponsibleDefects).toBe(1);
    expect(scoreA?.qualityScorePercent).toBe(90);
    expect(scoreA?.evidence).toHaveLength(1);
    expect(scoreA?.evidence[0].refCode).toBe('DEF-1405-0001');

    // op-b has 10 accepted pieces, 0 attributable defects (def-2 is NO_INDIVIDUAL_FAULT, def-3 is REPORTED/UNCONFIRMED)
    const scoreB = res.operatorScorecards.find((o) => o.userId === 'op-b');
    expect(scoreB).toBeDefined();
    expect(scoreB?.acceptedPieces).toBe(10);
    expect(scoreB?.confirmedResponsibleDefects).toBe(0);
    expect(scoreB?.qualityScorePercent).toBe(100);
    expect(scoreB?.evidence).toHaveLength(0);

    // Individual query for op-b strictly excludes NO_INDIVIDUAL_FAULT & REPORTED
    const opBOnly = await service.getWorkshopQualityKpis(managerActor, {
      from,
      to,
      userId: 'op-b',
    });
    expect(opBOnly.metrics.confirmedDefectRate.numerator).toBe(0);
    expect(opBOnly.metrics.confirmedDefectRate.denominator).toBe(10);
    expect(opBOnly.metrics.firstPassYield.rate).toBe(100);
    expect(opBOnly.costSummary.totalDefectCost).toBe(0);

    // Principle #8: ZERO calls to HR / payroll / bank / customer tables
    expect(prisma.employeeLeave.findMany).not.toHaveBeenCalled();
    expect(prisma.employeeLeave.count).not.toHaveBeenCalled();
    expect(prisma.salaryAdvance.findMany).not.toHaveBeenCalled();
    expect(prisma.salaryAdvance.aggregate).not.toHaveBeenCalled();
    expect(prisma.payrollSlip.findMany).not.toHaveBeenCalled();
    expect(prisma.employee.findMany).not.toHaveBeenCalled();
    expect(prisma.treasuryAccount.findMany).not.toHaveBeenCalled();
    expect(prisma.customer.findMany).not.toHaveBeenCalled();
  });

  it('reflects supervisor decision revision immediately in live subsequent KPI calls', async () => {
    const handovers = [
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `h-a-${i}`,
        productionOrderId: 'ord-1',
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        operatorUserId: 'user-a',
        operatorName: 'اپراتور الف',
        status: 'ACCEPTED',
        createdAt: new Date('2026-04-05T10:00:00.000Z'),
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `h-b-${i}`,
        productionOrderId: 'ord-1',
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        operatorUserId: 'user-b',
        operatorName: 'اپراتور ب',
        status: 'ACCEPTED',
        createdAt: new Date('2026-04-05T11:00:00.000Z'),
      })),
    ];

    const defectRecord: any = {
      id: 'def-rev-1',
      dossierNumber: 'DEF-1405-0099',
      productionOrderId: 'ord-1',
      discoveryStationCode: 'EDGE',
      originStationCode: 'SAW',
      symptomCode: 'SAW_CHIP',
      rootCause: 'WORKMANSHIP',
      severity: 'HIGH',
      status: 'CONFIRMED',
      attributionStatus: 'CONFIRMED',
      responsibleUserId: 'user-a',
      hasEvidence: true,
      disposition: 'REWORK',
      reworkMinutes: 20,
      materialScrapCost: 0,
      reworkLaborCost: 150_000,
      overheadCost: 0,
      totalDefectCost: 150_000,
      costCurrency: 'RIAL',
      evidenceSummary: 'بررسی اولیه سرپرست',
      description: 'نقص برش',
      createdAt: new Date('2026-04-06T10:00:00.000Z'),
      reviewedAt: new Date('2026-04-06T11:00:00.000Z'),
      resolvedAt: null,
      responsible: { id: 'user-a', fullName: 'اپراتور الف' },
    };

    const prisma = makePrismaMock(handovers, [defectRecord]);
    const service = new QualityKpiService(prisma as any);

    // قبل از اصلاح تصمیم: مسئول user-a است
    const before = await service.getWorkshopQualityKpis(managerActor, { from, to });
    expect(
      before.operatorScorecards.find((o) => o.userId === 'user-a')
        ?.confirmedResponsibleDefects,
    ).toBe(1);
    expect(
      before.operatorScorecards.find((o) => o.userId === 'user-b')
        ?.confirmedResponsibleDefects,
    ).toBe(0);

    // اصلاح تصمیم سرپرست: تغییر مسئول از user-a به user-b
    defectRecord.responsibleUserId = 'user-b';
    defectRecord.responsible = { id: 'user-b', fullName: 'اپراتور ب' };

    const afterReassign = await service.getWorkshopQualityKpis(managerActor, {
      from,
      to,
    });
    expect(
      afterReassign.operatorScorecards.find((o) => o.userId === 'user-a')
        ?.confirmedResponsibleDefects,
    ).toBe(0);
    expect(
      afterReassign.operatorScorecards.find((o) => o.userId === 'user-a')
        ?.qualityScorePercent,
    ).toBe(100);
    expect(
      afterReassign.operatorScorecards.find((o) => o.userId === 'user-b')
        ?.confirmedResponsibleDefects,
    ).toBe(1);
    expect(
      afterReassign.operatorScorecards.find((o) => o.userId === 'user-b')
        ?.qualityScorePercent,
    ).toBe(75);

    // اصلاح دوم: تغییر به NO_INDIVIDUAL_FAULT (ایراد دستگاه)
    defectRecord.attributionStatus = 'NO_INDIVIDUAL_FAULT';
    defectRecord.rootCause = 'MACHINE';
    defectRecord.responsibleUserId = null;
    defectRecord.responsible = null;

    const afterMachineFault = await service.getWorkshopQualityKpis(managerActor, {
      from,
      to,
    });
    expect(
      afterMachineFault.operatorScorecards.find((o) => o.userId === 'user-a')
        ?.confirmedResponsibleDefects,
    ).toBe(0);
    expect(
      afterMachineFault.operatorScorecards.find((o) => o.userId === 'user-b')
        ?.confirmedResponsibleDefects,
    ).toBe(0);
    // در سطح کارگاه همچنان دیده می‌شود
    expect(afterMachineFault.metrics.confirmedDefectRate.numerator).toBe(1);
    expect(afterMachineFault.byRootCause[0].rootCause).toBe('MACHINE');
  });

  it('returns rate: null and availability: NO_DATA when denominator is 0 (never fakes 0% or 100%)', async () => {
    const prisma = makePrismaMock([], []);
    const service = new QualityKpiService(prisma as any);

    const res = await service.getWorkshopQualityKpis(managerActor, { from, to });

    expect(res.metrics.firstPassYield.denominator).toBe(0);
    expect(res.metrics.firstPassYield.rate).toBeNull();
    expect(res.metrics.firstPassYield.availability).toBe('NO_DATA');

    expect(res.metrics.confirmedDefectRate.rate).toBeNull();
    expect(res.metrics.confirmedDefectRate.availability).toBe('NO_DATA');

    expect(res.metrics.reworkRate.rate).toBeNull();
    expect(res.metrics.reworkRate.availability).toBe('NO_DATA');

    expect(res.metrics.scrapRate.rate).toBeNull();
    expect(res.metrics.scrapRate.availability).toBe('NO_DATA');

    expect(res.metrics.totalDefectCost.rate).toBeNull();
    expect(res.metrics.totalDefectCost.availability).toBe('NO_DATA');
  });

  it('enforces authorization and validates date range', async () => {
    const prisma = makePrismaMock([], []);
    const service = new QualityKpiService(prisma as any);

    // اپراتور عادی نمی‌تواند شاخص کل کارگاه یا همکار دیگر را ببیند
    await expect(
      service.getWorkshopQualityKpis(
        { userId: 'op-1', role: 'STAFF', permissions: [] },
        { from, to },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.getWorkshopQualityKpis(
        { userId: 'op-1', role: 'STAFF', permissions: [] },
        { from, to, userId: 'op-2' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // اپراتور عادی می‌تواند شاخص خود را ببیند
    const selfRes = await service.getWorkshopQualityKpis(
      { userId: 'op-1', role: 'STAFF', permissions: [] },
      { from, to, userId: 'op-1' },
    );
    expect(selfRes.scope.userId).toBe('op-1');

    // سرپرست کارگاه با مجوز ساختاریافته دسترسی دارد
    const supRes = await service.getWorkshopQualityKpis(
      { userId: 'sup-1', role: 'STAFF', permissions: ['workshop:supervisor'] },
      { from, to },
    );
    expect(supRes.scope.from).toBe(from);

    // بازه نامعتبر
    await expect(
      service.getWorkshopQualityKpis(managerActor, {
        from: '2026-05-01T00:00:00.000Z',
        to: '2026-04-01T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('aggregates order defect cost breakdown cleanly separate from BOM baseline and excludes dismissed dossiers', async () => {
    const defects = [
      {
        id: 'd1',
        dossierNumber: 'DEF-1405-0101',
        productionOrderId: 'ord-55',
        discoveryStationCode: 'ASSM',
        originStationCode: 'SAW',
        symptomCode: 'SAW_CHIP',
        rootCause: 'WORKMANSHIP',
        severity: 'HIGH',
        status: 'RESOLVED',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'op-a',
        hasEvidence: true,
        disposition: 'SCRAP_REMAKE',
        reworkMinutes: 50,
        materialScrapCost: 1_200_000,
        reworkLaborCost: 450_000,
        overheadCost: 150_000,
        totalDefectCost: 1_800_000,
        costCurrency: 'RIAL',
        evidenceSummary: 'برش مجدد درب',
        description: 'لب‌پریدگی',
        createdAt: new Date('2026-04-10T08:00:00.000Z'),
        reviewedAt: new Date('2026-04-10T09:00:00.000Z'),
        resolvedAt: new Date('2026-04-10T11:00:00.000Z'),
        responsible: { id: 'op-a', fullName: 'علی برش‌کار' },
      },
      {
        id: 'd2',
        dossierNumber: 'DEF-1405-0102',
        productionOrderId: 'ord-55',
        discoveryStationCode: 'PAINT',
        originStationCode: 'CNC',
        symptomCode: 'CNC_OFFSET',
        rootCause: 'MACHINE',
        severity: 'MEDIUM',
        status: 'CONFIRMED',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        responsibleUserId: null,
        hasEvidence: true,
        disposition: 'REWORK',
        reworkMinutes: 40,
        materialScrapCost: 300_000,
        reworkLaborCost: 200_000,
        overheadCost: 100_000,
        totalDefectCost: 0, // fallback به جمع اجزا
        costCurrency: 'RIAL',
        evidenceSummary: 'کالیبراسیون محور Z',
        description: 'انحراف سی‌ان‌سی',
        createdAt: new Date('2026-04-12T08:00:00.000Z'),
        reviewedAt: new Date('2026-04-12T09:00:00.000Z'),
        resolvedAt: null,
        responsible: null,
      },
      {
        id: 'd3',
        dossierNumber: 'DEF-1405-0103',
        productionOrderId: 'ord-55',
        discoveryStationCode: 'QC_PACK',
        originStationCode: null,
        symptomCode: 'OTHER',
        rootCause: 'UNKNOWN',
        severity: 'LOW',
        status: 'DISMISSED',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        responsibleUserId: null,
        hasEvidence: false,
        disposition: 'DISMISSED',
        reworkMinutes: 100,
        materialScrapCost: 5_000_000,
        reworkLaborCost: 0,
        overheadCost: 0,
        totalDefectCost: 5_000_000,
        costCurrency: 'RIAL',
        evidenceSummary: null,
        description: 'رد شده',
        createdAt: new Date('2026-04-13T08:00:00.000Z'),
        reviewedAt: null,
        resolvedAt: null,
        responsible: null,
      },
    ];

    const prisma = makePrismaMock([], defects);
    const service = new QualityKpiService(prisma as any);

    const managerActor = { userId: 'u-mgr', role: 'MANAGER', permissions: [] };
    const breakdown = await service.getOrderDefectCostBreakdown(managerActor, 'ord-55');

    expect(breakdown.productionOrderId).toBe('ord-55');
    expect(breakdown.separateFromBomBaseline).toBe(true);
    expect(breakdown.currency).toBe('RIAL');
    expect(breakdown.dossierCount).toBe(2);
    expect(breakdown.materialScrapCost).toBe(1_500_000);
    expect(breakdown.reworkLaborCost).toBe(650_000);
    expect(breakdown.overheadCost).toBe(250_000);
    expect(breakdown.totalDefectCost).toBe(2_400_000);
    expect(breakdown.reworkMinutes).toBe(90);
    expect(breakdown.dossiers).toHaveLength(2);

    await expect(service.getOrderDefectCostBreakdown(managerActor, '   ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('never hides 100% failure as NO_DATA when acceptedHandovers=0 and separates confirmedDefectCost from REPORTED dossiers', async () => {
    const defects = [
      {
        id: 'c1',
        dossierNumber: 'DEF-1',
        productionOrderId: 'ord-x',
        discoveryStationCode: 'QC_PACK',
        originStationCode: 'SAW',
        symptomCode: 'SAW_CHIP',
        rootCause: 'WORKMANSHIP',
        severity: 'HIGH',
        status: 'CONFIRMED',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'op-1',
        hasEvidence: true,
        disposition: 'REWORK',
        reworkMinutes: 30,
        materialScrapCost: 0,
        reworkLaborCost: 400_000,
        overheadCost: 0,
        totalDefectCost: 400_000,
        costCurrency: 'RIAL',
        evidenceSummary: 'تأیید شده',
        description: 'نقص قطعی',
        createdAt: new Date('2026-04-10T10:00:00.000Z'),
        reviewedAt: new Date('2026-04-10T11:00:00.000Z'),
        resolvedAt: null,
        responsible: { id: 'op-1', fullName: 'اپراتور ۱' },
      },
      {
        id: 'u1',
        dossierNumber: 'DEF-2',
        productionOrderId: 'ord-x',
        discoveryStationCode: 'EDGE',
        originStationCode: null,
        symptomCode: 'OTHER',
        rootCause: 'UNKNOWN',
        severity: 'LOW',
        status: 'REPORTED',
        attributionStatus: 'UNCONFIRMED',
        responsibleUserId: null,
        hasEvidence: false,
        disposition: 'UNDER_REVIEW',
        reworkMinutes: 0,
        materialScrapCost: 900_000,
        reworkLaborCost: 0,
        overheadCost: 0,
        totalDefectCost: 900_000,
        costCurrency: 'RIAL',
        evidenceSummary: null,
        description: 'در انتظار بررسی',
        createdAt: new Date('2026-04-11T10:00:00.000Z'),
        reviewedAt: null,
        resolvedAt: null,
        responsible: null,
      },
    ];
    const prisma = makePrismaMock([], defects);
    const service = new QualityKpiService(prisma as any);

    const res = await service.getWorkshopQualityKpis(managerActor, { from, to });

    expect(res.metrics.firstPassYield).toMatchObject({
      denominator: 1,
      numerator: 0,
      rate: 0,
      availability: 'OK',
    });
    expect(res.metrics.confirmedDefectRate).toMatchObject({
      denominator: 1,
      numerator: 1,
      rate: 100,
      availability: 'OK',
    });
    expect(res.costSummary.totalDefectCost).toBe(1_300_000);
    expect(res.confirmedDefectCost).toBe(400_000);
  });

  it('STAB-10: denies plain STAFF without supervisor/reports permission from getOrderDefectCostBreakdown and allows MANAGER', async () => {
    const defects = [
      {
        id: 'def-ord-1',
        dossierNumber: 'DEF-1405-0010',
        productionOrderId: 'ord-cost-1',
        discoveryStationCode: 'EDGE',
        originStationCode: 'SAW',
        symptomCode: 'SAW_CHIP',
        rootCause: 'WORKMANSHIP',
        severity: 'MEDIUM',
        status: 'CONFIRMED',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'op-1',
        hasEvidence: true,
        disposition: 'REWORK',
        reworkMinutes: 20,
        materialScrapCost: 100_000,
        reworkLaborCost: 250_000,
        overheadCost: 50_000,
        totalDefectCost: 400_000,
        costCurrency: 'RIAL',
        evidenceSummary: 'تأیید',
        description: 'نقص',
        createdAt: new Date('2026-04-10T10:00:00.000Z'),
        reviewedAt: new Date('2026-04-10T11:00:00.000Z'),
        resolvedAt: null,
        responsible: { id: 'op-1', fullName: 'اپراتور ۱' },
      },
    ];
    const prisma = {
      ...makePrismaMock([], defects),
      productionOrder: {
        findUnique: jest.fn(async () => ({
          id: 'ord-cost-1',
          code: '59C01K',
          projectTitle: 'سفارش تست',
        })),
      },
    };
    const service = new QualityKpiService(prisma as any);

    await expect(
      service.getOrderDefectCostBreakdown(
        { userId: 'staff-1', role: 'STAFF', permissions: [] },
        'ord-cost-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const allowed = await service.getOrderDefectCostBreakdown(managerActor, 'ord-cost-1');
    expect(allowed.productionOrderId).toBe('ord-cost-1');
    expect(allowed.totalDefectCost).toBe(400_000);
    expect(allowed.dossierCount).toBe(1);
  });
});
