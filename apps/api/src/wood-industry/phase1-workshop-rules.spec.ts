import { BadRequestException } from '@nestjs/common';
import { WoodIndustryService } from './wood-industry.service';

describe('Phase 1 Workshop Rules: hardwareScope & Station Batch Review', () => {
  const makeWoodService = (prismaOverrides: any = {}) => {
    const prisma: any = {
      workstation: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([
          { code: 'SAW', name: 'برش', isActive: true, assignedUserId: null },
          { code: 'EDGE', name: 'نوار', isActive: true, assignedUserId: null },
          { code: 'CNC', name: 'CNC', isActive: true, assignedUserId: null },
          { code: 'ASSM', name: 'مونتاژ', isActive: true, assignedUserId: null },
          { code: 'QC_PACK', name: 'بسته‌بندی', isActive: true, assignedUserId: null },
        ]),
      },
      cuttingListItem: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      productionOrder: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      stationHandoverLog: {
        create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'hl-1', ...data })),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      productionScanLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      billOfMaterials: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'bom-1' }),
      },
      product: {
        create: jest.fn().mockResolvedValue({ id: 'prod-1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      productShortage: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cust-1',
          firstName: 'علی',
          lastName: 'احمدی',
          phones: [{ phone: '09121234567' }],
          address: null,
        }),
      },
      $queryRaw: jest.fn(),
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      ...prismaOverrides,
    };

    const service = new WoodIndustryService(
      prisma,
      {} as any,
      { broadcast: jest.fn() } as any,
      {} as any,
    );
    return { service, prisma };
  };

  describe('hardwareScope & route generation', () => {
    it('omits ASSM from Kardo AI auto-route when hardwareScope is NONE or ON_SITE, and keeps ASSM for WORKSHOP', async () => {
      const { service, prisma } = makeWoodService();
      prisma.cuttingListItem.findMany.mockResolvedValue([
        { partName: 'دیواره راست', materialType: 'MDF سفید', edgeL1: '2mm', notes: '' },
      ]);

      prisma.productionOrder.findUnique.mockResolvedValueOnce({ hardwareScope: 'NONE' });
      const noneRoute = await service.resolveKardoAiRouteForOrder(prisma, 'ord-none');
      expect(noneRoute).not.toContain('ASSM');
      expect(noneRoute).toContain('SAW');
      expect(noneRoute).toContain('QC_PACK');

      prisma.productionOrder.findUnique.mockResolvedValueOnce({ hardwareScope: 'ON_SITE' });
      const onSiteRoute = await service.resolveKardoAiRouteForOrder(prisma, 'ord-onsite');
      expect(onSiteRoute).not.toContain('ASSM');

      prisma.productionOrder.findUnique.mockResolvedValueOnce({ hardwareScope: 'WORKSHOP' });
      const workshopRoute = await service.resolveKardoAiRouteForOrder(prisma, 'ord-workshop');
      expect(workshopRoute).toContain('ASSM');
    });

    it('persists hardwareScope on createWoodProductionOrder and returns it in matrix report', async () => {
      const { service, prisma } = makeWoodService();
      prisma.billOfMaterials.findUnique.mockResolvedValue({
        id: 'bom-10',
        productId: 'prod-10',
        isActive: true,
        operations: [
          { step: 1, durationMinutes: 20, workstation: { code: 'SAW', isActive: true } },
          { step: 2, durationMinutes: 30, workstation: { code: 'ASSM', isActive: true } },
          { step: 3, durationMinutes: 15, workstation: { code: 'QC_PACK', isActive: true } },
        ],
      });
      prisma.productionOrder.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'ord-created', ...data }),
      );

      const created = await service.createWoodProductionOrder({
        bomId: 'bom-10',
        customerId: 'cust-1',
        hardwareScope: 'ON_SITE',
      });

      expect(created.hardwareScope).toBe('ON_SITE');
      expect(created.customRoute).toEqual(['SAW', 'QC_PACK']);

      // Bug #6: hardwareScope NONE/ON_SITE ALWAYS strips ASSM on creation even if client sends ASSM
      const forced = await service.createWoodProductionOrder({
        bomId: 'bom-10',
        customerId: 'cust-1',
        hardwareScope: 'ON_SITE',
        customRoute: ['SAW', 'ASSM', 'QC_PACK'],
      });
      expect(forced.customRoute).toEqual(['SAW', 'QC_PACK']);

      // Matrix report returns hardwareScope
      prisma.productionOrder.findMany.mockResolvedValueOnce([
        {
          id: 'ord-created',
          code: '59C01K',
          targetQuantity: 1,
          priority: 1,
          status: 'IN_PROGRESS',
          customRoute: ['SAW', 'QC_PACK'],
          hardwareScope: 'ON_SITE',
          cuttingListItems: [],
        },
      ]);
      const matrix = await service.getComprehensiveProductionMatrix();
      expect(matrix[0]?.hardwareScope).toBe('ON_SITE');
    });
  });

  describe('processStationBatchReview', () => {
    it('approves all incoming pieces at order level and resolves previous station from customRoute', async () => {
      const { service, prisma } = makeWoodService();
      prisma.productionOrder.findUnique.mockResolvedValue({
        id: 'ord-1',
        code: '59C01K',
        status: 'IN_PROGRESS',
        customRoute: ['SAW', 'EDGE', 'CNC', 'QC_PACK'],
        cuttingListItems: [
          { id: 'part-1', partName: 'بدنه چپ', quantity: 2 },
          { id: 'part-2', partName: 'درب راست', quantity: 3 },
        ],
      });

      const res = await service.processStationBatchReview(
        'ord-1',
        { currentStationCode: 'EDGE', action: 'APPROVE_ALL' },
        { userId: 'u-edge', fullName: 'اپراتور نوار', role: 'ADMIN' },
      );

      expect(res).toMatchObject({
        success: true,
        action: 'APPROVE_ALL',
        orderId: 'ord-1',
        currentStationCode: 'EDGE',
        targetPreviousStationCode: 'SAW',
        affectedCount: 5,
      });
      expect(prisma.stationHandoverLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            productionOrderId: 'ord-1',
            fromStationCode: 'SAW',
            toStationCode: 'EDGE',
            status: 'ACCEPTED',
            disposition: 'INCOMING_BATCH_ACCEPTED',
          }),
        }),
      );
    });

    it('rejects only selected defective pieces back to previous station and leaves healthy pieces untouched', async () => {
      const { service, prisma } = makeWoodService();
      const part1 = {
        id: 'part-1',
        productionOrderId: 'ord-1',
        partName: 'بدنه چپ',
        barcode: '59C01K-001',
        quantity: 3,
        currentStationCode: 'EDGE',
        completedStations: ['SAW'],
        status: 'ACCEPTED',
        pieceStatuses: [
          { index: 1, currentStationCode: 'EDGE', status: 'ACCEPTED', completedStations: ['SAW'] },
          { index: 2, currentStationCode: 'EDGE', status: 'ACCEPTED', completedStations: ['SAW'] },
          { index: 3, currentStationCode: 'EDGE', status: 'ACCEPTED', completedStations: ['SAW'] },
        ],
      };

      prisma.productionOrder.findUnique.mockResolvedValue({
        id: 'ord-1',
        code: '59C01K',
        status: 'IN_PROGRESS',
        customRoute: ['SAW', 'EDGE', 'QC_PACK'],
        cuttingListItems: [part1],
      });
      prisma.cuttingListItem.findUnique.mockResolvedValue(part1);
      prisma.$queryRaw
        .mockResolvedValueOnce([{ status: 'IN_PROGRESS', currentStage: 'EDGE' }])
        .mockResolvedValueOnce([part1]);

      // Empty pieces array must be rejected
      await expect(
        service.processStationBatchReview(
          'ord-1',
          { currentStationCode: 'EDGE', action: 'REJECT_SELECTED', pieces: [] },
          { userId: 'u-1', fullName: 'اپراتور', role: 'ADMIN' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      // Reject ONLY piece #2 of part-1
      const res = await service.processStationBatchReview(
        'ord-1',
        {
          currentStationCode: 'EDGE',
          action: 'REJECT_SELECTED',
          defectReason: 'SAW_CHIP',
          defectNotes: 'لب‌پریدگی لبه پایین',
          pieces: [{ partId: 'part-1', pieceIndex: 2 }],
        },
        { userId: 'u-1', fullName: 'اپراتور نوار', role: 'ADMIN' },
      );

      expect(res).toMatchObject({
        success: true,
        action: 'REJECT_SELECTED',
        orderId: 'ord-1',
        currentStationCode: 'EDGE',
        targetPreviousStationCode: 'SAW',
        affectedCount: 1,
      });

      expect(prisma.cuttingListItem.update).toHaveBeenCalledTimes(1);
      const updatedPieceStatuses =
        prisma.cuttingListItem.update.mock.calls[0][0].data.pieceStatuses;
      expect(updatedPieceStatuses).toHaveLength(3);
      // Piece 1 & 3 remain untouched at EDGE / ACCEPTED
      expect(updatedPieceStatuses[0]).toMatchObject({
        index: 1,
        currentStationCode: 'EDGE',
        status: 'ACCEPTED',
      });
      expect(updatedPieceStatuses[2]).toMatchObject({
        index: 3,
        currentStationCode: 'EDGE',
        status: 'ACCEPTED',
      });
      // Piece 2 rolled back to SAW with DEFECT_REPORTED / REWORK_IN_PROGRESS
      expect(updatedPieceStatuses[1]).toMatchObject({
        index: 2,
        currentStationCode: 'SAW',
        status: 'DEFECT_REPORTED',
        disposition: 'REWORK_IN_PROGRESS',
        defectReason: 'SAW_CHIP',
      });
    });

    it('locks duplicate incoming review unless isEdit is true, supports APPROVE_SELECTED, and restores rejected pieces on edit', async () => {
      const { service, prisma } = makeWoodService();
      const existingReviewLog = {
        id: 'hl-prev-1',
        productionOrderId: 'ord-1',
        partId: null,
        fromStationCode: 'SAW',
        toStationCode: 'MITER',
        operatorName: 'اپراتور اول',
        operatorUserId: 'u-miter',
        pieceIndex: 1,
        status: 'ACCEPTED',
        disposition: 'INCOMING_BATCH_REVIEWED',
        defectReason: 'SAW_CHIP',
        defectNotes: 'تست اولیه',
        createdAt: new Date('2026-12-14T08:00:00Z'),
        collaboratorsSnapshot: {
          kind: 'INCOMING_BATCH_REVIEW',
          action: 'REJECT_SELECTED',
          approvedPieceKeys: ['part-1:1'],
          rejectedPieceKeys: ['part-1:2'],
          totalPiecesAtReview: 2,
          targetPreviousStationCode: 'SAW',
          defectReason: 'SAW_CHIP',
          defectNotes: 'تست اولیه',
          isEdited: false,
          editCount: 0,
          reviewedAt: '2026-12-14T08:00:00.000Z',
        },
      };

      const part1AtSawForPiece2 = {
        id: 'part-1',
        productionOrderId: 'ord-1',
        partName: 'ستون راست',
        barcode: '59C01K-001',
        quantity: 2,
        currentStationCode: 'MITER',
        completedStations: ['SAW'],
        status: 'ACCEPTED',
        pieceStatuses: [
          { index: 1, currentStationCode: 'MITER', status: 'ACCEPTED', completedStations: ['SAW'] },
          {
            index: 2,
            currentStationCode: 'SAW',
            status: 'DEFECT_REPORTED',
            disposition: 'REWORK_IN_PROGRESS',
            completedStations: [],
          },
        ],
      };

      prisma.productionOrder.findUnique.mockResolvedValue({
        id: 'ord-1',
        code: '59C01K',
        status: 'IN_PROGRESS',
        customRoute: ['SAW', 'MITER', 'QC_PACK'],
        cuttingListItems: [part1AtSawForPiece2],
      });
      prisma.stationHandoverLog.findFirst.mockResolvedValue(existingReviewLog);

      // 1) Duplicate submission without isEdit must be rejected
      await expect(
        service.processStationBatchReview(
          'ord-1',
          { currentStationCode: 'MITER', action: 'APPROVE_ALL' },
          { userId: 'u-miter', fullName: 'اپراتور فارسی‌بر', role: 'ADMIN' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      // 2) getStationBatchReview returns persisted locked review
      const fetched = await service.getStationBatchReview('ord-1', 'MITER');
      expect(fetched.review).toMatchObject({
        id: 'hl-prev-1',
        stationCode: 'MITER',
        previousStationCode: 'SAW',
        action: 'REJECT_SELECTED',
        approvedPieceKeys: ['part-1:1'],
        rejectedPieceKeys: ['part-1:2'],
        isEdited: false,
      });

      // 3) Edit mode with APPROVE_SELECTED restores previously rejected piece-2 back to MITER
      prisma.cuttingListItem.findUnique.mockResolvedValue(part1AtSawForPiece2);
      prisma.$queryRaw
        .mockResolvedValueOnce([{ status: 'IN_PROGRESS', currentStage: 'MITER' }])
        .mockResolvedValueOnce([part1AtSawForPiece2]);

      const editRes = await service.processStationBatchReview(
        'ord-1',
        {
          currentStationCode: 'MITER',
          action: 'APPROVE_SELECTED',
          isEdit: true,
          approvedPieces: [
            { partId: 'part-1', pieceIndex: 1 },
            { partId: 'part-1', pieceIndex: 2 },
          ],
        },
        { userId: 'u-miter', fullName: 'اپراتور فارسی‌بر', role: 'ADMIN' },
      );

      expect(editRes).toMatchObject({
        success: true,
        action: 'APPROVE_SELECTED',
        affectedCount: 2,
      });
      expect(editRes.review).toMatchObject({
        action: 'APPROVE_SELECTED',
        approvedPieceKeys: ['part-1:1', 'part-1:2'],
        rejectedPieceKeys: [],
        isEdited: true,
        editCount: 1,
      });
      expect(prisma.cuttingListItem.update).toHaveBeenCalledTimes(1);
      const restoredStatuses = prisma.cuttingListItem.update.mock.calls[0][0].data.pieceStatuses;
      expect(restoredStatuses[1]).toMatchObject({
        index: 2,
        currentStationCode: 'MITER',
        status: 'ACCEPTED',
        disposition: 'REWORK_ACCEPTED',
      });
    });
  });
});
