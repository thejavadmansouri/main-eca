import { BadRequestException } from '@nestjs/common';
import { WoodIndustryService } from './wood-industry.service';
import { hasPiecePassedStation } from './piece-routing';

type Row = Record<string, any>;

function createQcMockPrisma() {
  const orders = new Map<string, Row>();
  const parts = new Map<string, Row>();
  const handoverLogs: Row[] = [];
  const scanLogs: Row[] = [];
  const workstations = [
    { id: 'ws-1', code: 'SAW', name: 'برش ورق', isActive: true, assignedUserId: 'op-saw' },
    { id: 'ws-2', code: 'CNC', name: 'سی‌ان‌سی', isActive: true, assignedUserId: 'op-cnc' },
    { id: 'ws-3', code: 'PAINT', name: 'سالن رنگ', isActive: true, assignedUserId: 'op-paint' },
    { id: 'ws-4', code: 'MITER', name: 'فارسی‌بر', isActive: true, assignedUserId: 'op-miter' },
    { id: 'ws-5', code: 'VENEER_PRESS', name: 'پرس روکش', isActive: true, assignedUserId: 'op-veneer' },
  ];
  let seq = 0;

  const order1: Row = {
    id: 'ord-1',
    code: '59C01K',
    customerName: 'آقای محمدی',
    projectTitle: 'کابینت مدرن',
    status: 'IN_PROGRESS',
    currentStage: 'SAW',
    customRoute: ['SAW', 'CNC', 'PAINT'],
    progressPercent: 10,
    lastPieceNumber: 3,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  orders.set(order1.id, order1);

  const part1: Row = {
    id: 'part-1',
    productionOrderId: 'ord-1',
    partName: 'درب کابینت دیواری',
    barcode: '59C01K-R01',
    materialType: 'MDF سفید ۱۶ میل',
    lengthMm: 720,
    widthMm: 400,
    thicknessMm: 16,
    quantity: 3,
    isCnc: true,
    currentStationCode: 'SAW',
    status: 'PENDING',
    completedStations: [],
    pieceStatuses: [
      { index: 1, pieceBarcode: '59C01K-001', currentStationCode: 'SAW', status: 'PENDING', completedStations: [] },
      { index: 2, pieceBarcode: '59C01K-002', currentStationCode: 'SAW', status: 'PENDING', completedStations: [] },
      { index: 3, pieceBarcode: '59C01K-003', currentStationCode: 'SAW', status: 'PENDING', completedStations: [] },
    ],
  };
  parts.set(part1.id, part1);

  const tx: any = {
    productionOrder: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const o = orders.get(where.id);
        if (!o) return null;
        return {
          ...o,
          ...(include?.cuttingListItems
            ? { cuttingListItems: Array.from(parts.values()).filter((p) => p.productionOrderId === o.id) }
            : {}),
        };
      }),
      findMany: jest.fn(async () =>
        Array.from(orders.values()).map((o) => ({
          ...o,
          cuttingListItems: Array.from(parts.values()).filter((p) => p.productionOrderId === o.id),
        })),
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id)!;
        const next = { ...cur, ...data };
        orders.set(where.id, next);
        return next;
      }),
    },
    cuttingListItem: {
      findUnique: jest.fn(async ({ where }: any) => parts.get(where.id) ?? null),
      findFirst: jest.fn(async ({ where }: any) => parts.get(where.id) ?? null),
      findMany: jest.fn(async ({ where }: any) =>
        Array.from(parts.values()).filter((p) => !where?.productionOrderId || p.productionOrderId === where.productionOrderId),
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = parts.get(where.id)!;
        const next = { ...cur, ...data };
        parts.set(where.id, next);
        return next;
      }),
    },
    workstation: {
      findUnique: jest.fn(async ({ where }: any) => workstations.find((w) => w.code === where.code) ?? null),
      findFirst: jest.fn(async ({ where }: any) => {
        const codes = where?.code?.in ?? [where?.code];
        return workstations.find((w) => codes.includes(w.code)) ?? null;
      }),
      findMany: jest.fn(async () => workstations),
    },
    staffNotification: {
      create: jest.fn(async ({ data }: any) => ({ id: `n-${++seq}`, ...data })),
      createMany: jest.fn(async () => ({ count: 1 })),
    },
    stationHandoverLog: {
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async ({ where }: any) => handoverLogs.find((l) => l.id === where.id) ?? null),
      findMany: jest.fn(async () =>
        handoverLogs
          .filter((l) => l.status !== 'ACCEPTED')
          .map((l) => ({
            ...l,
            productionOrder: orders.get(l.productionOrderId),
            part: parts.get(l.partId),
          }))
          .reverse(),
      ),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `hlog-${++seq}`, createdAt: new Date(), ...data };
        handoverLogs.push(row);
        return row;
      }),
    },
    productionScanLog: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `slog-${++seq}`, ...data };
        scanLogs.push(row);
        return row;
      }),
    },
    employeeLeave: {
      findMany: jest.fn(async () => [{ id: 'lv-1', status: 'PENDING', leaveType: 'DAILY', days: 2 }]),
    },
    salaryAdvance: {
      findMany: jest.fn(async () => [{ id: 'adv-1', status: 'PENDING', amount: 50000000 }]),
    },
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, id: string) => {
      const sql = strings.join('?');
      if (sql.includes('"ProductionOrder"')) {
        const o = orders.get(id);
        return o ? [o] : [];
      }
      if (sql.includes('"CuttingListItem"')) {
        const p = parts.get(id);
        return p ? [p] : [];
      }
      return [];
    }),
    $transaction: jest.fn(async (cb: (client: any) => Promise<any>) => cb(tx)),
  };

  return { prisma: tx, orders, parts, handoverLogs };
}

describe('QC Gate, SmartCut Full Sheet Plan, and Control Center', () => {
  it('keeps sheetPlanItems intact on SAW queue even after a piece moves to CNC', async () => {
    const { prisma } = createQcMockPrisma();
    const service = new WoodIndustryService(prisma, { send: jest.fn() } as any, undefined as any, undefined as any);

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        status: 'ACCEPTED',
      },
      { userId: 'op-saw', role: 'STAFF', fullName: 'اپراتور برش' },
    );

    const sawQueue = await service.getStationQueue('SAW');
    expect(sawQueue.orders).toHaveLength(1);
    // Remaining at SAW = 2 pieces
    expect(sawQueue.orders[0].cuttingListItems[0].quantity).toBe(2);
    // Full SmartCut sheet plan still has all 3 pieces so cut pieces stay on the sheet with changed color
    expect((sawQueue.orders[0] as any).sheetPlanItems[0].quantity).toBe(3);
    expect((sawQueue.orders[0] as any).sheetPlanItems[0].pieceStatuses).toHaveLength(3);
  });

  it('returns defective piece to previous stage with photo & reason, or escalates to Manager Control Center', async () => {
    const { prisma, parts } = createQcMockPrisma();
    const service = new WoodIndustryService(prisma, { send: jest.fn() } as any, undefined as any, undefined as any);

    // Move pieces 1 and 2 from SAW to CNC
    for (const idx of [1, 2]) {
      await service.processStationHandover(
        {
          productionOrderId: 'ord-1',
          partId: 'part-1',
          pieceIndex: idx,
          fromStationCode: 'SAW',
          toStationCode: 'CNC',
          status: 'ACCEPTED',
        },
        { userId: 'op-saw', role: 'STAFF', fullName: 'اپراتور برش' },
      );
    }

    // At CNC: piece 1 fails QC and is sent back to previous stage (SAW) with photo and reason
    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'CNC',
        toStationCode: 'SAW',
        status: 'DEFECT_REPORTED',
        disposition: 'RETURNED_TO_PREVIOUS_STAGE',
        defectReason: 'SAW_CHIP',
        defectNotes: 'لب‌پریدگی لبه پایین',
        photoUrl: '/uploads/photo/qc-photo-1',
      },
      { userId: 'op-cnc', role: 'STAFF', fullName: 'اپراتور CNC' },
    );

    const p1AfterReturn = parts.get('part-1')!.pieceStatuses.find((p: any) => p.index === 1);
    expect(p1AfterReturn.currentStationCode).toBe('SAW');
    expect(p1AfterReturn.status).toBe('DEFECT_REPORTED');
    expect(p1AfterReturn.photoUrl).toBe('/uploads/photo/qc-photo-1');

    // At CNC: piece 2 fails QC and is escalated to Manager
    const escLog = await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 2,
        fromStationCode: 'CNC',
        toStationCode: 'CNC',
        status: 'MANAGER_REVIEW',
        disposition: 'ESCALATED_TO_MANAGER',
        defectReason: 'DIMENSION_ERROR',
        defectNotes: '۲ میلی‌متر کسری عرض — تصمیم مدیر لازم است',
        photoUrl: '/uploads/photo/qc-photo-2',
      },
      { userId: 'op-cnc', role: 'STAFF', fullName: 'اپراتور CNC' },
    );

    // Operator cannot bypass manager escalation
    await expect(
      service.processStationHandover(
        {
          productionOrderId: 'ord-1',
          partId: 'part-1',
          pieceIndex: 2,
          fromStationCode: 'CNC',
          toStationCode: 'PAINT',
          status: 'ACCEPTED',
        },
        { userId: 'op-cnc', role: 'STAFF', fullName: 'اپراتور CNC' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Control center aggregates escalated QC, returned QC, pending leaves, and pending advances
    const cc = await service.getWorkshopControlCenter();
    expect(cc.summary.escalatedQcCount).toBe(1);
    expect(cc.summary.returnedToPrevQcCount).toBe(1);
    expect(cc.summary.pendingLeavesCount).toBe(1);
    expect(cc.summary.pendingAdvancesCount).toBe(1);
    expect(cc.qcItems[0]).toMatchObject({
      pieceIndex: 2,
      isEscalatedToManager: true,
      photoUrl: '/uploads/photo/qc-photo-2',
      defectReason: 'DIMENSION_ERROR',
    });

    // Manager approves piece 2 to advance to next stage (PAINT)
    await service.resolveControlCenterQc(
      escLog.id,
      {
        decision: 'APPROVE_TO_NEXT',
        managerNotes: 'قابل قبول است؛ به رنگ ارسال شود',
      },
      { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' },
    );

    const p2Resolved = parts.get('part-1')!.pieceStatuses.find((p: any) => p.index === 2);
    expect(p2Resolved.currentStationCode).toBe('PAINT');
    expect(p2Resolved.status).toBe('ACCEPTED');
  });

  it('BUG-14: SCRAP_REMAKE removes piece from returnedToPrevQcCount and active control center list while keeping it in SAW queue', async () => {
    const { prisma, parts } = createQcMockPrisma();
    const service = new WoodIndustryService(prisma, { send: jest.fn() } as any, undefined as any, undefined as any);

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        status: 'ACCEPTED',
      },
      { userId: 'op-saw', role: 'STAFF', fullName: 'اپراتور برش' },
    );

    const escLog = await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'CNC',
        toStationCode: 'CNC',
        status: 'MANAGER_REVIEW',
        disposition: 'ESCALATED_TO_MANAGER',
        defectReason: 'DIMENSION_ERROR',
        defectNotes: 'ابعاد اشتباه — نیاز به برش مجدد',
      },
      { userId: 'op-cnc', role: 'STAFF', fullName: 'اپراتور CNC' },
    );

    const ccBefore = await service.getWorkshopControlCenter();
    expect(ccBefore.summary.escalatedQcCount).toBe(1);
    expect(ccBefore.summary.returnedToPrevQcCount).toBe(0);
    expect(ccBefore.qcItems).toHaveLength(1);

    await service.resolveControlCenterQc(
      escLog.id,
      {
        decision: 'SCRAP_REMAKE',
        managerNotes: 'برش و ساخت مجدد انجام شود',
      },
      { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' },
    );

    const p1 = parts.get('part-1')!.pieceStatuses.find((p: any) => p.index === 1);
    expect(p1.currentStationCode).toBe('SAW');
    expect(p1.status).toBe('REWORK');
    expect(p1.disposition).toBe('SCRAP_REMAKE_ORDERED');
    expect(p1.remakeRequested).toBe(true);
    expect(p1.qcResolvedDisposition).toBe('SCRAP_REMAKE');

    const ccAfter = await service.getWorkshopControlCenter();
    expect(ccAfter.summary.escalatedQcCount).toBe(0);
    expect(ccAfter.summary.returnedToPrevQcCount).toBe(0);
    expect(ccAfter.summary.totalActiveQcCount).toBe(0);
    expect(ccAfter.qcItems).toHaveLength(0);

    const sawQueue = await service.getStationQueue('SAW');
    expect(sawQueue.orders).toHaveLength(1);
    expect((sawQueue.orders[0].cuttingListItems[0].pieceStatuses as any[])?.some((p: any) => p.index === 1)).toBe(true);
  });

  it('returns MITER -> CNC cleanly: keeps SAW completed, clears CNC/MITER completion, updates row & order stage, and skips CNC gate on backward return', async () => {
    const { prisma, orders, parts } = createQcMockPrisma();
    const order = orders.get('ord-1')!;
    order.customRoute = ['SAW', 'CNC', 'MITER', 'VENEER_PRESS'];
    order.currentStage = 'MITER';

    const singlePart = {
      id: 'part-miter',
      productionOrderId: 'ord-1',
      partName: 'ستون — strip-side',
      barcode: '59C001-R06',
      materialType: 'MDF 16mm',
      lengthMm: 750,
      widthMm: 100,
      thicknessMm: 16,
      quantity: 1,
      isCnc: true,
      currentStationCode: 'MITER',
      status: 'ACCEPTED',
      completedStations: ['SAW', 'CNC'],
      isCut: true,
      isCncDone: true,
      pieceStatuses: [
        {
          index: 1,
          pieceBarcode: '59C001-R06',
          currentStationCode: 'MITER',
          status: 'ACCEPTED',
          completedStations: ['SAW', 'CNC'],
        },
      ],
      // Even if designSnapshot has an unapproved op, backward return MITER -> CNC must NOT fail assertCncDesignReady
      designSnapshot: {
        cncOps: [{ opId: 'op-1', type: 'GROOVE', depthMm: null, depthSource: 'UNSET' }],
      },
    };
    parts.clear();
    parts.set(singlePart.id, singlePart);

    const service = new WoodIndustryService(prisma, { send: jest.fn() } as any, undefined as any, undefined as any);

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-miter',
        pieceIndex: 1,
        fromStationCode: 'MITER',
        toStationCode: 'CNC',
        status: 'DEFECT_REPORTED',
        disposition: 'RETURNED_TO_PREVIOUS_STAGE',
        defectReason: 'CNC_OFFSET',
        defectNotes: 'خطای ابزار در شیار فارسی',
      },
      { userId: 'op-miter', role: 'STAFF', fullName: 'اپراتور فارسی‌بر' },
    );

    const updatedRow = parts.get('part-miter')!;
    const updatedPiece = updatedRow.pieceStatuses[0];

    // Piece state: SAW done, CNC rework, MITER pending
    expect(updatedPiece.currentStationCode).toBe('CNC');
    expect(updatedPiece.status).toBe('DEFECT_REPORTED');
    expect(updatedPiece.completedStations).toEqual(['SAW']);
    expect(hasPiecePassedStation(order.customRoute, updatedRow, updatedPiece, 'SAW')).toBe(true);
    expect(hasPiecePassedStation(order.customRoute, updatedRow, updatedPiece, 'CNC')).toBe(false);
    expect(hasPiecePassedStation(order.customRoute, updatedRow, updatedPiece, 'MITER')).toBe(false);

    // Row state synced accurately
    expect(updatedRow.currentStationCode).toBe('CNC');
    expect(updatedRow.completedStations).toEqual(['SAW']);
    expect(updatedRow.isCut).toBe(true);
    expect(updatedRow.isCncDone).toBe(false);

    // Order currentStage rolled back to CNC
    expect(orders.get('ord-1')!.currentStage).toBe('CNC');
  });

  it('blocks SAW -> SAW no-op returns and duplicate Control Center manager decisions transactionally while separating all 3 QC states', async () => {
    const { prisma, parts } = createQcMockPrisma();
    const service = new WoodIndustryService(prisma, { send: jest.fn() } as any, undefined as any, undefined as any);

    // Move piece 1 to CNC then return it to SAW
    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        status: 'ACCEPTED',
      },
      { userId: 'op-saw', role: 'STAFF', fullName: 'اپراتور برش' },
    );

    const retLog = await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'CNC',
        toStationCode: 'SAW',
        status: 'DEFECT_REPORTED',
        disposition: 'RETURNED_TO_PREVIOUS_STAGE',
        defectReason: 'SAW_CHIP',
      },
      { userId: 'op-cnc', role: 'STAFF', fullName: 'اپراتور CNC' },
    );

    const p1AtSaw = parts.get('part-1')!.pieceStatuses.find((p: any) => p.index === 1);
    expect(p1AtSaw.completedStations).toEqual([]);

    const cc1 = await service.getWorkshopControlCenter();
    expect(cc1.summary.returnedToPrevQcCount).toBe(1);
    expect(cc1.summary.escalatedQcCount).toBe(0);
    expect((cc1.summary as any).scrapRemakeOrderedCount).toBe(0);
    expect(cc1.qcItems[0].canReturnToPrevious).toBe(false);
    expect(cc1.qcItems[0].qcState).toBe('RETURNED_TO_PREVIOUS_STAGE');

    // Manager trying to RETURN_TO_PREVIOUS on a piece already at SAW (no previous station) must be rejected!
    await expect(
      service.resolveControlCenterQc(
        retLog.id,
        { decision: 'RETURN_TO_PREVIOUS' },
        { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Manager issues SCRAP_REMAKE once -> succeeds and increments scrapRemakeOrderedCount separately
    await service.resolveControlCenterQc(
      retLog.id,
      { decision: 'SCRAP_REMAKE', managerNotes: 'برش مجدد از ابتدا' },
      { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' },
    );

    const cc2 = await service.getWorkshopControlCenter();
    expect(cc2.summary.returnedToPrevQcCount).toBe(0);
    expect(cc2.summary.escalatedQcCount).toBe(0);
    expect((cc2.summary as any).scrapRemakeOrderedCount).toBe(1);
    expect(cc2.qcItems).toHaveLength(0);

    // Duplicate SCRAP_REMAKE on the same piece must be rejected transactionally!
    await expect(
      service.resolveControlCenterQc(
        retLog.id,
        { decision: 'SCRAP_REMAKE' },
        { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('STAB-37: surfaces APPROVED advances awaiting treasury payout and masks medicalCertUrl/iban without HR/Treasury perms', async () => {
    const { prisma } = createQcMockPrisma();
    (prisma.employeeLeave.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'leave-1',
        status: 'PENDING',
        medicalCertUrl: '/uploads/photo/med-1',
        employee: { id: 'emp-1', firstName: 'علی', lastName: 'رضایی' },
      },
    ]);
    (prisma.salaryAdvance.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'adv-approved',
        status: 'APPROVED',
        amount: 5_000_000,
        employee: {
          id: 'emp-1',
          firstName: 'علی',
          lastName: 'رضایی',
          bankAccount: '1234',
          iban: 'IR00112233',
        },
      },
    ]);
    const service = new WoodIndustryService(prisma, { send: jest.fn() } as any, undefined as any, undefined as any);

    // 1. Workshop manager without HR/treasury perms gets hrAccessDenied + zero HR leaks
    const plainMgr = await service.getWorkshopControlCenter({
      userId: 'mgr-shop',
      role: 'MANAGER',
      permissions: ['wood:manage'],
    });
    expect(plainMgr.capabilities?.hrAccessDenied).toBe(true);
    expect(plainMgr.pendingLeaves).toEqual([]);
    expect(plainMgr.pendingAdvances).toEqual([]);

    // 2. Treasury payout manager receives APPROVED advance with iban/bankAccount intact
    const treasuryMgr = await service.getWorkshopControlCenter({
      userId: 'mgr-tr',
      role: 'MANAGER',
      permissions: ['treasury:payroll_pay'],
    });
    expect(treasuryMgr.summary.pendingAdvancesCount).toBe(1);
    expect(treasuryMgr.summary.awaitingPayoutAdvancesCount).toBe(1);
    expect(treasuryMgr.pendingAdvances[0].status).toBe('APPROVED');
    expect(treasuryMgr.pendingAdvances[0].employee.iban).toBe('IR00112233');
    expect((prisma.salaryAdvance.findMany as jest.Mock)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: { in: ['PENDING', 'APPROVED'] } },
      }),
    );

    // 3. hr:view only manager sees leave medicalCertUrl, but advance IBAN is omitted without treasury perm
    const hrViewMgr = await service.getWorkshopControlCenter({
      userId: 'mgr-hrv',
      role: 'MANAGER',
      permissions: ['hr:view'],
    });
    expect(hrViewMgr.pendingLeaves[0].medicalCertUrl).toBe('/uploads/photo/med-1');
    expect(hrViewMgr.pendingAdvances[0].employee.iban).toBeUndefined();
  });
});
