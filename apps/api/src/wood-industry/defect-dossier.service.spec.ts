import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DefectDossierService, type WorkshopActor } from './defect-dossier.service';
import { StationMemoryService } from './station-memory.service';
import { NON_INDIVIDUAL_DEFECT_ROOT_CAUSES } from './dto/phase7-workshop.dto';

const operatorActor: WorkshopActor = {
  userId: 'user-op-1',
  role: 'STAFF',
  permissions: ['wood:shop_floor'],
  fullName: 'علی رضایی',
};

const incomingOperatorActor: WorkshopActor = {
  userId: 'user-op-2',
  role: 'STAFF',
  permissions: ['wood:shop_floor'],
  fullName: 'مهدی کریمی',
};

const supervisorActor: WorkshopActor = {
  userId: 'user-sup-1',
  role: 'STAFF',
  permissions: ['workshop:supervisor'],
  fullName: 'مهندس سرپرست',
};

const salesOnlyActor: WorkshopActor = {
  userId: 'user-sales-1',
  role: 'SALES',
  permissions: ['sales:pos'],
  fullName: 'فروشنده فروشگاه',
};

function createMockPrisma(overrides: Record<string, any> = {}) {
  const prisma: any = {
    productionOrder: {
      findUnique: jest.fn().mockResolvedValue({ id: 'ord-1', code: 'MO-1405-001' }),
    },
    cuttingListItem: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'part-1',
        productionOrderId: 'ord-1',
        barcode: 'MO-1405-001-P1',
        pieceBarcodes: ['MO-1405-001-P1-1', 'MO-1405-001-P1-2'],
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    stationHandoverLog: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    stationCollaborator: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    operatorWorkSession: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    partBarcodePrintLog: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    productionScanLog: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    assemblyPieceBinding: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    workstation: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    defectDossier: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({
          id: 'dos-1',
          ...data,
          createdAt: new Date('2026-04-15T08:00:00.000Z'),
          updatedAt: new Date('2026-04-15T08:00:00.000Z'),
          reporter: { id: data.reporterUserId, fullName: 'علی رضایی', username: 'ali', role: 'STAFF' },
          executor: data.executorUserId
            ? { id: data.executorUserId, fullName: 'حسن برشکار', username: 'hasan', role: 'STAFF' }
            : null,
          reviewer: null,
          responsible: null,
          productionOrder: { id: data.productionOrderId, code: 'MO-1405-001', customerName: 'آقای حسینی', projectTitle: 'کابینت سفید', status: 'IN_PROGRESS', currentStage: 'ASSM' },
          part: null,
          events: [],
        }),
      ),
      update: jest.fn().mockImplementation(({ where, data }: any) =>
        Promise.resolve({
          id: where.id,
          ...data,
          events: [],
        }),
      ),
    },
    defectDossierEvent: {
      create: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({
          id: 'ev-1',
          ...data,
          createdAt: new Date('2026-04-15T08:00:00.000Z'),
          actor: { id: data.actorUserId, fullName: 'کاربر', username: 'u', role: 'STAFF' },
        }),
      ),
    },
    stationShiftHandover: {
      create: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({
          id: 'sh-1',
          ...data,
          createdAt: new Date('2026-04-15T14:00:00.000Z'),
          updatedAt: new Date('2026-04-15T14:00:00.000Z'),
          outgoingUser: { id: data.outgoingUserId, fullName: 'علی رضایی', username: 'ali', role: 'STAFF' },
          incomingUser: null,
          acknowledgedBy: null,
        }),
      ),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockImplementation(({ where, data }: any) =>
        Promise.resolve({
          id: where.id,
          ...data,
        }),
      ),
    },
    stationMemoryNote: {
      create: jest.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({
          id: 'mn-1',
          ...data,
          createdAt: new Date('2026-04-15T10:00:00.000Z'),
          updatedAt: new Date('2026-04-15T10:00:00.000Z'),
          author: { id: data.authorUserId, fullName: 'علی رضایی', username: 'ali', role: 'STAFF' },
          productionOrder: null,
        }),
      ),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockImplementation(({ where, data }: any) =>
        Promise.resolve({
          id: where.id,
          ...data,
        }),
      ),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'aud-1' }),
    },
    // نباید هیچ‌وقت توسط گزارش/بررسی خرابی فراخوانی شوند
    employee: { update: jest.fn(), findUnique: jest.fn() },
    payrollSlip: { create: jest.fn(), update: jest.fn() },
    salaryAdvance: { create: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(async (cb: any) => cb(prisma)),
    ...overrides,
  };
  return prisma;
}

describe('Phase 7: DefectDossierService & StationMemoryService', () => {
  describe('DefectDossierService.reportDefect (Principle #7 invariants)', () => {
    it('creates an unblamed initial report, snapshots origin executor & collaborators, writes event/audit/WS, and never touches HR/payroll', async () => {
      const prisma = createMockPrisma();
      const events = { broadcast: jest.fn() } as any;

      prisma.stationHandoverLog.findFirst.mockResolvedValueOnce({
        operatorUserId: 'user-saw-lead',
        collaboratorsSnapshot: [{ userId: 'user-saw-helper-1' }],
      });
      prisma.stationCollaborator.findMany.mockResolvedValueOnce([
        { userId: 'user-saw-lead', role: 'LEAD' },
        { userId: 'user-saw-helper-2', role: 'HELPER' },
      ]);
      prisma.user.findMany.mockResolvedValueOnce([
        { id: 'user-saw-helper-1', fullName: 'همکار ۱', username: 'h1', role: 'STAFF' },
        { id: 'user-saw-lead', fullName: 'حسن برشکار', username: 'hasan', role: 'STAFF' },
        { id: 'user-saw-helper-2', fullName: 'همکار ۲', username: 'h2', role: 'STAFF' },
      ]);

      const service = new DefectDossierService(prisma, events);
      const result = await service.reportDefect(operatorActor, {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 2,
        discoveryStationCode: 'ASSEMBLY',
        originStationCode: 'CUTTING',
        symptomCode: 'SAW_CHIP',
        severity: 'HIGH',
        description: 'لب‌پریدگی روی لبه طولی در هنگام مونتاژ مشاهده شد.',
        evidencePhotos: ['https://cdn.example/photo1.jpg'],
      });

      // اصل ۷: گزارش اولیه بدون انتساب مقصر و بدون علت قطعی
      expect(result.status).toBe('REPORTED');
      expect(result.rootCause).toBe('UNKNOWN');
      expect(result.attributionStatus).toBe('UNCONFIRMED');
      expect(result.responsibleUserId).toBeNull();
      expect(result.hasEvidence).toBe(true);

      // نرمال‌سازی کد ایستگاه و شماره جلالی پرونده
      expect(result.discoveryStationCode).toBe('ASSM');
      expect(result.originStationCode).toBe('SAW');
      expect(result.dossierNumber).toMatch(/^DEF-14\d{2}-0001$/);
      expect(result.pieceBarcode).toBe('MO-1405-001-P1-2');

      // اسنپ‌شات صرفاً خواندنی سابقه ایستگاه مبدأ
      expect(result.executorUserId).toBe('user-saw-lead');
      expect(result.collaboratorUserIds).toEqual(
        expect.arrayContaining(['user-saw-lead', 'user-saw-helper-1', 'user-saw-helper-2']),
      );
      expect(result.collaborators).toHaveLength(3);

      // ثبت رویداد تغییرناپذیر، ممیزی و WS
      expect(prisma.defectDossierEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'REPORTED',
            toStatus: 'REPORTED',
            newRootCause: 'UNKNOWN',
            newResponsibleUserId: null,
          }),
        }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'DEFECT_DOSSIER_REPORTED',
            entity: 'DefectDossier',
          }),
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith({
        type: 'workshop.changed',
        orderId: 'ord-1',
      });

      // هیچ تماسی با HR و حقوق نباید وجود داشته باشد
      expect(prisma.employee.update).not.toHaveBeenCalled();
      expect(prisma.payrollSlip.create).not.toHaveBeenCalled();
      expect(prisma.salaryAdvance.create).not.toHaveBeenCalled();
    });

    it('sets hasEvidence = false when no evidencePhotos are attached and increments Jalali dossier sequence', async () => {
      const prisma = createMockPrisma();
      prisma.defectDossier.findFirst.mockResolvedValueOnce({
        dossierNumber: 'DEF-1405-0012',
      });
      const service = new DefectDossierService(prisma);

      const result = await service.reportDefect(operatorActor, {
        productionOrderId: 'ord-1',
        discoveryStationCode: 'EDGE',
        symptomCode: 'PVC_DEFECT',
        description: 'جداشدگی گوشه نوار پی‌وی‌سی',
      });

      expect(result.hasEvidence).toBe(false);
      expect(result.dossierNumber).toMatch(/^DEF-14\d{2}-0013$/);
      expect(result.responsibleUserId).toBeNull();
    });

    it('rejects users without workshop access with ForbiddenException', async () => {
      const prisma = createMockPrisma();
      const service = new DefectDossierService(prisma);

      await expect(
        service.reportDefect(salesOnlyActor, {
          productionOrderId: 'ord-1',
          discoveryStationCode: 'ASSM',
          symptomCode: 'OTHER',
          description: 'تست دسترسی',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFoundException when productionOrder does not exist', async () => {
      const prisma = createMockPrisma();
      prisma.productionOrder.findUnique.mockResolvedValueOnce(null);
      const service = new DefectDossierService(prisma);

      await expect(
        service.reportDefect(operatorActor, {
          productionOrderId: 'missing-ord',
          discoveryStationCode: 'ASSM',
          symptomCode: 'OTHER',
          description: 'سفارش ناموجود',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('DefectDossierService.reviewOrReviseDefect (Supervisor guardrails & revision audit)', () => {
    const baseExistingDossier = {
      id: 'dos-1',
      dossierNumber: 'DEF-1405-0001',
      productionOrderId: 'ord-1',
      partId: 'part-1',
      pieceIndex: 1,
      pieceBarcode: 'MO-1405-001-P1-1',
      discoveryStationCode: 'ASSM',
      originStationCode: 'SAW',
      reworkTargetStationCode: null,
      symptomCode: 'SAW_CHIP',
      rootCause: 'UNKNOWN',
      severity: 'HIGH',
      status: 'REPORTED',
      attributionStatus: 'UNCONFIRMED',
      reporterUserId: 'user-op-1',
      executorUserId: 'user-saw-lead',
      collaboratorUserIds: ['user-saw-lead'],
      reviewerUserId: null,
      responsibleUserId: null,
      description: 'لب‌پریدگی لبه',
      evidencePhotos: [],
      evidenceSummary: null,
      resolutionNote: null,
      disposition: null,
      reworkMinutes: 0,
      materialScrapCost: 0,
      reworkLaborCost: 0,
      overheadCost: 0,
      totalDefectCost: 0,
      costCurrency: 'RIAL',
      hasEvidence: false,
      linkedHandoverLogId: null,
      reviewedAt: null,
      resolvedAt: null,
      version: 1,
      events: [],
    };

    it('forbids non-supervisors from reviewing defects', async () => {
      const prisma = createMockPrisma();
      const service = new DefectDossierService(prisma);

      await expect(
        service.reviewOrReviseDefect(operatorActor, 'dos-1', {
          status: 'UNDER_REVIEW',
          rootCause: 'MACHINE',
          attributionStatus: 'NO_INDIVIDUAL_FAULT',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ConflictException (409) when expectedVersion does not match', async () => {
      const prisma = createMockPrisma();
      prisma.defectDossier.findUnique.mockResolvedValueOnce({
        ...baseExistingDossier,
        version: 3,
      });
      const service = new DefectDossierService(prisma);

      await expect(
        service.reviewOrReviseDefect(supervisorActor, 'dos-1', {
          status: 'CONFIRMED',
          rootCause: 'MACHINE',
          attributionStatus: 'NO_INDIVIDUAL_FAULT',
          expectedVersion: 2,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('blocks CONFIRMED individual attribution when NO documented evidence exists', async () => {
      const prisma = createMockPrisma();
      prisma.defectDossier.findUnique.mockResolvedValueOnce({
        ...baseExistingDossier,
        evidencePhotos: [],
      });
      const service = new DefectDossierService(prisma);

      await expect(
        service.reviewOrReviseDefect(supervisorActor, 'dos-1', {
          status: 'CONFIRMED',
          rootCause: 'WORKMANSHIP',
          attributionStatus: 'CONFIRMED',
          responsibleUserId: 'user-saw-lead',
          hasEvidence: false,
          evidenceSummary: '',
        }),
      ).rejects.toThrow(
        new BadRequestException(
          'انتساب مسئولیت به فرد بدون ثبت مدرک یا شواهد بررسی مجاز نیست.',
        ),
      );
    });

    it.each(NON_INDIVIDUAL_DEFECT_ROOT_CAUSES)(
      'blocks CONFIRMED individual attribution when rootCause is %s',
      async (nonIndividualCause) => {
        const prisma = createMockPrisma();
        prisma.defectDossier.findUnique.mockResolvedValueOnce({
          ...baseExistingDossier,
          evidencePhotos: ['https://cdn.example/proof.jpg'],
        });
        const service = new DefectDossierService(prisma);

        await expect(
          service.reviewOrReviseDefect(supervisorActor, 'dos-1', {
            status: 'CONFIRMED',
            rootCause: nonIndividualCause,
            attributionStatus: 'CONFIRMED',
            responsibleUserId: 'user-saw-lead',
            hasEvidence: true,
            evidenceSummary: 'گزارش بررسی سرپرست',
          }),
        ).rejects.toThrow(
          new BadRequestException(
            'در علل دستگاه، طراحی، متریال، تأمین‌کننده یا نامشخص نمی‌توان فرد را مسئول قطعی ثبت کرد؛ وضعیت را NO_INDIVIDUAL_FAULT انتخاب کنید.',
          ),
        );
      },
    );

    it('forces responsibleUserId = null whenever attributionStatus is not CONFIRMED and computes rework labor cost from Workstation.hourlyRate', async () => {
      const prisma = createMockPrisma();
      const events = { broadcast: jest.fn() } as any;
      prisma.defectDossier.findUnique.mockResolvedValueOnce({
        ...baseExistingDossier,
      });
      prisma.workstation.findFirst.mockResolvedValueOnce({
        hourlyRate: 1_200_000, // ۱٬۲۰۰٬۰۰۰ ریال در ساعت -> ۳۰ دقیقه = ۶۰۰٬۰۰۰ ریال
      });
      const service = new DefectDossierService(prisma, events);

      const updated = await service.reviewOrReviseDefect(supervisorActor, 'dos-1', {
        status: 'CONFIRMED',
        rootCause: 'MACHINE',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        responsibleUserId: 'user-saw-lead', // باید اجباراً null شود
        reworkTargetStationCode: 'SAW',
        disposition: 'REWORK',
        evidenceSummary: 'لقی تیغه خط‌زن دستگاه پانل‌بر مشاهده شد.',
        reworkMinutes: 30,
        materialScrapCost: 2_500_000,
        overheadCost: 400_000,
        expectedVersion: 1,
      });

      expect(updated.responsibleUserId).toBeNull();
      expect(updated.attributionStatus).toBe('NO_INDIVIDUAL_FAULT');
      expect(updated.reworkLaborCost).toBe(600_000);
      expect(updated.totalDefectCost).toBe(3_500_000);
      expect(updated.version).toBe(2);
      expect(prisma.defectDossierEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'REVIEWED',
            fromStatus: 'REPORTED',
            toStatus: 'CONFIRMED',
            previousResponsibleUserId: null,
            newResponsibleUserId: null,
            previousRootCause: 'UNKNOWN',
            newRootCause: 'MACHINE',
          }),
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith({
        type: 'workshop.changed',
        orderId: 'ord-1',
      });
    });

    it('allows CONFIRMED individual attribution for WORKMANSHIP with documented evidence, then logs DECISION_REVISED on revision', async () => {
      const prisma = createMockPrisma();
      // مرحله اول: بررسی با مدرک و انتساب فرد
      prisma.defectDossier.findUnique.mockResolvedValueOnce({
        ...baseExistingDossier,
      });
      const service = new DefectDossierService(prisma);

      const firstReview = await service.reviewOrReviseDefect(supervisorActor, 'dos-1', {
        status: 'CONFIRMED',
        rootCause: 'WORKMANSHIP',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'user-saw-lead',
        evidenceSummary: 'خطای تنظیم خط‌کش برش با وجود نقشه واضح تأیید شد.',
        hasEvidence: true,
        disposition: 'REWORK',
        materialScrapCost: 1_000_000,
        reworkLaborCost: 500_000,
        overheadCost: 200_000,
        expectedVersion: 1,
      });

      expect(firstReview.responsibleUserId).toBe('user-saw-lead');
      expect(firstReview.hasEvidence).toBe(true);
      expect(firstReview.totalDefectCost).toBe(1_700_000);
      expect(firstReview.version).toBe(2);

      // مرحله دوم: اصلاح تصمیم پس از بررسی مجدد (تغییر از خطای فرد به خطای دستگاه)
      prisma.defectDossier.findUnique.mockResolvedValueOnce({
        ...baseExistingDossier,
        status: 'CONFIRMED',
        rootCause: 'WORKMANSHIP',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: 'user-saw-lead',
        hasEvidence: true,
        reviewedAt: new Date('2026-04-15T09:00:00.000Z'),
        version: 2,
      });

      const revised = await service.reviewOrReviseDefect(supervisorActor, 'dos-1', {
        status: 'RESOLVED',
        rootCause: 'MACHINE',
        attributionStatus: 'NO_INDIVIDUAL_FAULT',
        responsibleUserId: null,
        resolutionNote: 'در بازبینی بعدی مشخص شد گونیای میز پانل‌بر از کالیبره خارج بوده است.',
        expectedVersion: 2,
        note: 'تبرئه اپراتور پس از تست گونیا',
      });

      expect(revised.responsibleUserId).toBeNull();
      expect(revised.rootCause).toBe('MACHINE');
      expect(revised.version).toBe(3);
      expect(prisma.defectDossierEvent.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'DECISION_REVISED',
            fromStatus: 'CONFIRMED',
            toStatus: 'RESOLVED',
            previousResponsibleUserId: 'user-saw-lead',
            newResponsibleUserId: null,
            previousRootCause: 'WORKMANSHIP',
            newRootCause: 'MACHINE',
            note: 'تبرئه اپراتور پس از تست گونیا',
          }),
        }),
      );
    });
  });

  describe('DefectDossierService.getPieceTimeline (Unified physical piece history)', () => {
    it('aggregates chronological timeline across CuttingListItem, PrintLog, ScanLog, HandoverLog, WorkSession, AssemblyBinding and DefectDossier', async () => {
      const prisma = createMockPrisma();
      prisma.cuttingListItem.findMany.mockResolvedValueOnce([
        {
          id: 'part-1',
          productionOrderId: 'ord-1',
          partName: 'دیواره چپ یونیت',
          materialType: 'MDF سفید ۱۶ میل',
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          quantity: 2,
          barcode: 'MO-100-P1',
          pieceBarcodes: ['MO-100-P1-1', 'MO-100-P1-2'],
          partKind: 'COMPONENT',
          currentStationCode: 'ASSM',
          status: 'ACCEPTED',
          replacesPieceBarcode: null,
          createdAt: new Date('2026-04-14T07:00:00.000Z'),
          productionOrder: {
            id: 'ord-1',
            code: 'MO-100',
            customerName: 'آقای نادری',
            projectTitle: 'کابینت آشپزخانه',
            status: 'IN_PROGRESS',
            currentStage: 'ASSM',
          },
        },
        {
          id: 'part-remake-1',
          productionOrderId: 'ord-1',
          partName: 'دیواره چپ یونیت (بازسازی)',
          materialType: 'MDF سفید ۱۶ میل',
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          quantity: 1,
          barcode: 'MO-100-P1-R1',
          pieceBarcodes: ['MO-100-P1-R1-1'],
          partKind: 'COMPONENT',
          currentStationCode: 'SAW',
          status: 'PENDING',
          replacesPieceBarcode: 'MO-100-P1-1',
          createdAt: new Date('2026-04-14T13:00:00.000Z'),
          productionOrder: {
            id: 'ord-1',
            code: 'MO-100',
            customerName: 'آقای نادری',
            projectTitle: 'کابینت آشپزخانه',
            status: 'IN_PROGRESS',
            currentStage: 'ASSM',
          },
        },
      ]);

      prisma.partBarcodePrintLog.findMany.mockResolvedValueOnce([
        {
          id: 'pr-1',
          partId: 'part-1',
          barcode: 'MO-100-P1-1',
          printedBy: 'اپراتور برش',
          action: 'ISSUE',
          pieceIndex: 1,
          reason: 'INITIAL',
          printedAt: new Date('2026-04-14T08:00:00.000Z'),
        },
      ]);

      prisma.productionScanLog.findMany.mockResolvedValueOnce([
        {
          id: 'sc-1',
          barcode: 'MO-100-P1-1',
          operatorName: 'حسن برشکار',
          stationCode: 'SAW',
          action: 'START',
          isSuccess: true,
          message: 'شروع برش',
          scannedAt: new Date('2026-04-14T08:30:00.000Z'),
        },
      ]);

      prisma.operatorWorkSession.findMany.mockResolvedValueOnce([
        {
          id: 'ws-1',
          partId: 'part-1',
          stationCode: 'SAW',
          operatorName: 'حسن برشکار',
          status: 'CLOSED',
          startedAt: new Date('2026-04-14T08:35:00.000Z'),
          endedAt: new Date('2026-04-14T08:50:00.000Z'),
          durationMinutes: 15,
          operator: { id: 'u-saw', fullName: 'حسن برشکار', username: 'hasan', role: 'STAFF' },
        },
      ]);

      prisma.stationHandoverLog.findMany.mockResolvedValueOnce([
        {
          id: 'ho-1',
          partId: 'part-1',
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          operatorName: 'حسن برشکار',
          pieceIndex: 1,
          status: 'ACCEPTED',
          createdAt: new Date('2026-04-14T09:00:00.000Z'),
        },
      ]);

      prisma.assemblyPieceBinding.findMany.mockResolvedValueOnce([
        {
          id: 'ab-1',
          parentPieceBarcode: 'MO-100-UNIT-1',
          childPieceBarcode: 'MO-100-P1-1',
          bindingMode: 'STRICT_SLOT_BINDING',
          slotId: 'LEFT_SIDE',
          status: 'CONSUMED_IN_ASSEMBLY',
          replacesPieceBarcode: null,
          boundAt: new Date('2026-04-14T11:00:00.000Z'),
          createdAt: new Date('2026-04-14T11:00:00.000Z'),
          parentItem: { id: 'unit-1', partName: 'یونیت زمینی', barcode: 'MO-100-UNIT-1' },
          childItem: { id: 'part-1', partName: 'دیواره چپ یونیت', barcode: 'MO-100-P1' },
        },
      ]);

      prisma.defectDossier.findMany.mockResolvedValueOnce([
        {
          id: 'dos-9',
          dossierNumber: 'DEF-1405-0009',
          discoveryStationCode: 'ASSM',
          originStationCode: 'SAW',
          symptomCode: 'SAW_CHIP',
          rootCause: 'MACHINE',
          status: 'RESOLVED',
          attributionStatus: 'NO_INDIVIDUAL_FAULT',
          description: 'لب‌پریدگی لبه',
          totalDefectCost: 1_500_000,
          createdAt: new Date('2026-04-14T12:00:00.000Z'),
          reporter: { id: 'u-1', fullName: 'علی رضایی', username: 'ali', role: 'STAFF' },
          events: [
            {
              id: 'ev-91',
              action: 'REPORTED',
              toStatus: 'REPORTED',
              note: 'ثبت گزارش اولیه',
              createdAt: new Date('2026-04-14T12:00:00.000Z'),
              actor: { id: 'u-1', fullName: 'علی رضایی', username: 'ali', role: 'STAFF' },
            },
          ],
        },
      ]);

      const service = new DefectDossierService(prisma);
      const result = await service.getPieceTimeline(operatorActor, 'MO-100-P1-1');

      expect(result.pieceBarcode).toBe('MO-100-P1-1');
      expect(result.pieceIndex).toBe(1);
      expect(result.counts).toEqual({
        prints: 1,
        scans: 1,
        handovers: 1,
        workSessions: 1,
        bindings: 1,
        defects: 1,
        totalEvents: 7,
      });
      expect(result.lineage.replacedByItems).toHaveLength(1);
      expect(result.timeline.map((e) => e.category)).toEqual([
        'BARCODE_PRINT',
        'SCAN',
        'WORK_SESSION',
        'HANDOVER',
        'ASSEMBLY_BINDING',
        'DEFECT_REPORTED',
        'REMAKE_LINEAGE',
      ]);
    });

    it('throws NotFoundException when barcode/part ref has no records', async () => {
      const prisma = createMockPrisma();
      const service = new DefectDossierService(prisma);

      await expect(
        service.getPieceTimeline(operatorActor, 'NON-EXISTENT-999'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('DefectDossierService.listDefects & getDefectDetail (5-role hydration)', () => {
    it('returns full dossier detail and summary with all 5 roles hydrated', async () => {
      const prisma = createMockPrisma();
      const row = {
        id: 'dos-2',
        dossierNumber: 'DEF-1405-0002',
        productionOrderId: 'ord-1',
        discoveryStationCode: 'ASSM',
        originStationCode: 'SAW',
        symptomCode: 'DIMENSION_ERROR',
        rootCause: 'WORKMANSHIP',
        severity: 'MEDIUM',
        status: 'CONFIRMED',
        attributionStatus: 'CONFIRMED',
        reporterUserId: 'u-rep',
        executorUserId: 'u-exec',
        collaboratorUserIds: ['u-exec', 'u-col'],
        reviewerUserId: 'u-rev',
        responsibleUserId: 'u-exec',
        description: 'مغایرت ۲ میلی‌متر در عرض',
        totalDefectCost: 1_200_000,
        version: 2,
        reporter: { id: 'u-rep', fullName: 'گزارش‌دهنده', username: 'rep', role: 'STAFF' },
        executor: { id: 'u-exec', fullName: 'مجری برش', username: 'exec', role: 'STAFF' },
        reviewer: { id: 'u-rev', fullName: 'سرپرست بررسی', username: 'rev', role: 'MANAGER' },
        responsible: { id: 'u-exec', fullName: 'مجری برش', username: 'exec', role: 'STAFF' },
        productionOrder: { id: 'ord-1', code: 'MO-1405-001', customerName: 'آقای حسینی', projectTitle: 'کابینت', status: 'IN_PROGRESS', currentStage: 'ASSM' },
        part: { id: 'part-1', partName: 'دیواره چپ', barcode: 'MO-1405-001-P1' },
        events: [{ id: 'ev-1', action: 'REPORTED', createdAt: new Date('2026-04-15T08:00:00.000Z') }],
      };
      prisma.defectDossier.findMany.mockResolvedValueOnce([row]);
      prisma.defectDossier.count.mockResolvedValueOnce(1);
      prisma.defectDossier.findUnique.mockResolvedValueOnce(row);
      prisma.user.findMany.mockResolvedValue([
        { id: 'u-exec', fullName: 'مجری برش', username: 'exec', role: 'STAFF' },
        { id: 'u-col', fullName: 'همکار برش', username: 'col', role: 'STAFF' },
      ]);

      const service = new DefectDossierService(prisma);
      const list = await service.listDefects(operatorActor, {
        discoveryStationCode: 'ASSEMBLY',
        originStationCode: 'CUTTING',
      });

      expect(list.total).toBe(1);
      expect(list.summary.totalCost).toBe(1_200_000);
      expect(list.summary.confirmedAttributionCount).toBe(1);
      expect(list.items[0].reporter.fullName).toBe('گزارش‌دهنده');
      expect(list.items[0].executor?.fullName).toBe('مجری برش');
      expect(list.items[0].reviewer?.fullName).toBe('سرپرست بررسی');
      expect(list.items[0].responsible?.fullName).toBe('مجری برش');
      expect(list.items[0].collaborators).toHaveLength(2);

      const detail = await service.getDefectDetail(operatorActor, 'dos-2');
      expect(detail.dossierNumber).toBe('DEF-1405-0002');
      expect(detail.collaborators).toHaveLength(2);
    });
  });

  describe('StationMemoryService (Shift Handover & Searchable Station Memory)', () => {
    it('creates a shift handover, blocks outgoing operator self-ack, and allows incoming operator to acknowledge', async () => {
      const prisma = createMockPrisma();
      const events = { broadcast: jest.fn() } as any;
      const service = new StationMemoryService(prisma, events);

      const created = await service.createShiftHandover(operatorActor, {
        stationCode: 'CUTTING',
        shiftDate: '2026-04-15T06:00:00.000Z',
        shiftCode: 'MORNING',
        wipSummary: '۱۲ قطعه از سفارش MO-1405-001 برش خورد و ۴ قطعه باقی مانده است.',
        downtimeMinutes: 25,
        downtimeReason: 'تعویض تیغه خط‌زن',
        solutionNote: 'تیغه نو نصب و گونیا تنظیم شد.',
        tags: ['تیغه', 'پانل‌بر'],
      });

      expect(created.stationCode).toBe('SAW');
      expect(created.status).toBe('SUBMITTED');
      expect(created.downtimeMinutes).toBe(25);

      // تحویل‌دهنده عادی نمی‌تواند تحویل خودش را تأیید کند
      prisma.stationShiftHandover.findUnique.mockResolvedValueOnce({
        id: 'sh-1',
        stationCode: 'SAW',
        outgoingUserId: 'user-op-1',
        incomingUserId: null,
        status: 'SUBMITTED',
      });
      await expect(
        service.acknowledgeShiftHandover(operatorActor, 'sh-1'),
      ).rejects.toThrow(ForbiddenException);

      // اپراتور شیفت بعدی تحویل را تأیید می‌کند
      prisma.stationShiftHandover.findUnique.mockResolvedValueOnce({
        id: 'sh-1',
        stationCode: 'SAW',
        outgoingUserId: 'user-op-1',
        incomingUserId: null,
        status: 'SUBMITTED',
      });
      const acked = await service.acknowledgeShiftHandover(incomingOperatorActor, 'sh-1');
      expect(acked.status).toBe('ACKNOWLEDGED');
      expect(acked.acknowledgedById).toBe('user-op-2');
      expect(events.broadcast).toHaveBeenCalledWith({
        type: 'workshop.changed',
        orderId: null,
      });

      prisma.stationShiftHandover.findMany.mockResolvedValueOnce([acked]);
      prisma.stationShiftHandover.count.mockResolvedValueOnce(1);
      const listRes = await service.listShiftHandovers(operatorActor, {
        stationCode: 'CUTTING',
        status: 'ACKNOWLEDGED',
      });
      expect(listRes.total).toBe(1);
      expect(listRes.items).toHaveLength(1);
    });

    it('creates a station memory note and restricts pin toggling to author or supervisor', async () => {
      const prisma = createMockPrisma();
      const service = new StationMemoryService(prisma);

      const note = await service.createMemoryNote(operatorActor, {
        stationCode: 'EDGE_BANDING',
        entryType: 'MACHINE_TIP',
        title: 'دمای مناسب چسب گرانول در زمستان',
        content: 'برای نوار ۲ میل روی MDF سفید، دما روی ۱۹۵ درجه بهترین چسبندگی را دارد.',
        tags: ['چسب', 'دما'],
        isPinned: false,
      });

      expect(note.stationCode).toBe('EDGE');
      expect(note.entryType).toBe('MACHINE_TIP');

      // کاربر غیرنویسنده و غیرسرپرست اجازه پین ندارد
      prisma.stationMemoryNote.findUnique.mockResolvedValueOnce({
        id: 'mn-1',
        authorUserId: 'user-op-1',
        isPinned: false,
        productionOrderId: null,
      });
      await expect(
        service.togglePinMemoryNote(incomingOperatorActor, 'mn-1'),
      ).rejects.toThrow(ForbiddenException);

      // سرپرست می‌تواند پین کند
      prisma.stationMemoryNote.findUnique.mockResolvedValueOnce({
        id: 'mn-1',
        authorUserId: 'user-op-1',
        isPinned: false,
        productionOrderId: null,
      });
      const toggled = await service.togglePinMemoryNote(supervisorActor, 'mn-1');
      expect(toggled.isPinned).toBe(true);
    });

    it('searches across StationMemoryNote, StationShiftHandover, and DefectDossier resolutions in unified chronological order', async () => {
      const prisma = createMockPrisma();
      prisma.stationMemoryNote.findMany.mockResolvedValueOnce([
        {
          id: 'mn-10',
          stationCode: 'SAW',
          entryType: 'SOLUTION',
          title: 'رفع لب‌پریدگی با تنظیم ارتفاع تیغه خط‌زن',
          content: 'ارتفاع تیغه خط‌زن روی ۰.۸ میلی‌متر تنظیم شود.',
          downtimeMinutes: 0,
          tags: ['لب‌پریدگی'],
          mediaUrls: [],
          isPinned: true,
          createdAt: new Date('2026-04-15T11:00:00.000Z'),
          author: { id: 'u-1', fullName: 'حسن برشکار', username: 'hasan', role: 'STAFF' },
          productionOrder: null,
        },
      ]);
      prisma.stationShiftHandover.findMany.mockResolvedValueOnce([
        {
          id: 'sh-10',
          stationCode: 'SAW',
          shiftCode: 'MORNING',
          shiftDate: new Date('2026-04-15T13:30:00.000Z'),
          wipSummary: 'سفارش MO-200 تکمیل شد',
          downtimeMinutes: 20,
          downtimeReason: 'تنظیم تیغه خط‌زن برای جلوگیری از لب‌پریدگی',
          issuesNote: null,
          solutionNote: 'کالیبراسیون انجام شد',
          tags: ['لب‌پریدگی'],
          mediaUrls: [],
          status: 'ACKNOWLEDGED',
          outgoingUser: { id: 'u-1', fullName: 'حسن برشکار', username: 'hasan', role: 'STAFF' },
          incomingUser: null,
          acknowledgedBy: null,
          createdAt: new Date('2026-04-15T13:30:00.000Z'),
        },
      ]);
      prisma.defectDossier.findMany.mockResolvedValueOnce([
        {
          id: 'dos-10',
          dossierNumber: 'DEF-1405-0010',
          productionOrderId: 'ord-1',
          discoveryStationCode: 'ASSM',
          originStationCode: 'SAW',
          symptomCode: 'SAW_CHIP',
          rootCause: 'TOOL_WEAR',
          status: 'RESOLVED',
          description: 'لب‌پریدگی گوشه ورق',
          evidenceSummary: 'کند شدن تیغه پس از ۲۰۰ ورق',
          resolutionNote: 'تعویض تیغه و دوباره‌کاری قطعه',
          reworkMinutes: 25,
          totalDefectCost: 900_000,
          evidencePhotos: [],
          resolvedAt: new Date('2026-04-15T12:15:00.000Z'),
          createdAt: new Date('2026-04-15T10:00:00.000Z'),
          updatedAt: new Date('2026-04-15T12:15:00.000Z'),
          reviewer: { id: 'u-sup', fullName: 'مهندس سرپرست', username: 'sup', role: 'MANAGER' },
          reporter: { id: 'u-2', fullName: 'علی رضایی', username: 'ali', role: 'STAFF' },
          productionOrder: { id: 'ord-1', code: 'MO-200', customerName: 'آقای حسینی', projectTitle: 'کابینت' },
        },
      ]);

      const service = new StationMemoryService(prisma);
      const res = await service.searchStationMemory(operatorActor, {
        stationCode: 'CUTTING',
        q: 'لب‌پریدگی',
      });

      expect(res.total).toBe(3);
      expect(res.counts).toEqual({
        notes: 1,
        handovers: 1,
        defectResolutions: 1,
      });
      // مرتب‌سازی نزولی زمانی (جدیدترین اول)
      expect(res.items.map((item) => item.source)).toEqual([
        'SHIFT_HANDOVER',
        'DEFECT_RESOLUTION',
        'MEMORY_NOTE',
      ]);
      expect(res.items[0].stationCode).toBe('SAW');
      expect(res.items[1].content).toContain('تعویض تیغه');
    });
  });

  describe('concurrency lock & audit consistency in reviewOrReviseDefect', () => {
    it('throws ConflictException when locked row version changed inside transaction and logs effectiveAttributionStatus on DISMISSED', async () => {
      const prisma = createMockPrisma();
      const existingDossier = {
        id: 'dos-lock-1',
        dossierNumber: 'DEF-1405-0999',
        productionOrderId: 'ord-1',
        discoveryStationCode: 'ASSM',
        originStationCode: 'SAW',
        symptomCode: 'SAW_CHIP',
        rootCause: 'UNKNOWN',
        severity: 'MEDIUM',
        status: 'REPORTED',
        attributionStatus: 'UNCONFIRMED',
        responsibleUserId: null,
        hasEvidence: false,
        evidencePhotos: [],
        disposition: 'UNDER_REVIEW',
        reworkMinutes: 0,
        materialScrapCost: 0,
        reworkLaborCost: 0,
        overheadCost: 0,
        totalDefectCost: 0,
        reviewedAt: null,
        resolvedAt: null,
        version: 1,
        events: [],
        productionOrder: { id: 'ord-1', code: 'MO-1405-001' },
      };
      prisma.defectDossier.findUnique.mockResolvedValue(existingDossier);
      prisma.$queryRaw = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'dos-lock-1', version: 2 }]);

      const service = new DefectDossierService(prisma);

      await expect(
        service.reviewOrReviseDefect(supervisorActor, 'dos-lock-1', {
          status: 'DISMISSED',
          rootCause: 'UNKNOWN',
          attributionStatus: 'UNCONFIRMED',
          expectedVersion: 1,
        }),
      ).rejects.toThrow(ConflictException);

      // حالا با نسخه همگام و status=DISMISSED → در event و audit باید NO_INDIVIDUAL_FAULT ثبت شود
      prisma.defectDossier.findUnique.mockResolvedValue({
        ...existingDossier,
        version: 2,
      });
      prisma.$queryRaw = jest
        .fn()
        .mockResolvedValueOnce([{ id: 'dos-lock-1', version: 2 }]);
      await service.reviewOrReviseDefect(supervisorActor, 'dos-lock-1', {
        status: 'DISMISSED',
        rootCause: 'UNKNOWN',
        attributionStatus: 'UNCONFIRMED',
        expectedVersion: 2,
      });

      expect(prisma.defectDossierEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            meta: expect.objectContaining({
              newAttributionStatus: 'NO_INDIVIDUAL_FAULT',
              version: 3,
            }),
          }),
        }),
      );
    });
  });
});
