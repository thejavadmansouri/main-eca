import { WorkshopPackingService } from './workshop-packing.service';

function makePackingPrisma(initialOrder: any) {
  const order = JSON.parse(JSON.stringify(initialOrder));
  const itemsById = new Map<string, any>(
    (order.cuttingListItems || []).map((r: any) => [r.id, JSON.parse(JSON.stringify(r))]),
  );
  const updatedItems: any[] = [];

  const tx: any = {
    $queryRaw: jest.fn(async () => [{ id: order.id }]),
    productionOrder: {
      findUnique: jest.fn(async () => ({
        ...order,
        cuttingListItems: Array.from(itemsById.values()).map((r) => JSON.parse(JSON.stringify(r))),
      })),
      update: jest.fn(async ({ data }: any) => ({ ...order, ...data })),
    },
    workstation: {
      findMany: jest.fn(async () => [
        { code: 'ASSM', name: 'مونتاژ', isActive: true, assignedUserId: 'u-1' },
        { code: 'QC_PACK', name: 'بسته‌بندی', isActive: true, assignedUserId: 'u-1' },
      ]),
    },
    productionStageUpdate: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => ({ id: 'stage-upd-1', ...data })),
    },
    warehouse: {
      findUniqueOrThrow: jest.fn(async () => ({ id: 'wh-1', name: 'آماده', isActive: true })),
      upsert: jest.fn(async () => ({ id: 'wh-1', name: 'آماده', isActive: true })),
    },
    locationType: {
      upsert: jest.fn(async () => ({ id: 'lt-1', depth: 1 })),
    },
    location: {
      upsert: jest.fn(async () => ({ id: 'loc-1', name: 'آماده تحویل', isActive: true, deletedAt: null, warehouseId: 'wh-1' })),
    },
    inventoryLog: {
      update: jest.fn(async ({ data }: any) => data),
    },
    cuttingListItem: {
      update: jest.fn(async ({ where, data }: any) => {
        const cur = itemsById.get(where.id);
        const next = { ...cur, ...JSON.parse(JSON.stringify(data)) };
        itemsById.set(where.id, next);
        updatedItems.push(next);
        return next;
      }),
    },
    operatorWorkSession: {
      findMany: jest.fn(async () => []),
      aggregate: jest.fn(async () => ({ _sum: { durationMinutes: 0 } })),
    },
  };

  const prisma: any = {
    $transaction: jest.fn(async (fn: (t: any) => Promise<any>) => fn(tx)),
    _tx: tx,
    _itemsById: itemsById,
    _updatedItems: updatedItems,
  };
  return prisma;
}

describe('WorkshopPackingService (SUB_ASSEMBLY, CONSUMED_IN_ASSEMBLY & superseded SCRAPPED)', () => {
  const user = { userId: 'u-1', username: 'packer', role: 'MANAGER' };

  it('allows finish() when bound children are CONSUMED_IN_ASSEMBLY and superseded scraps exist, preserving their terminal statuses', async () => {
    const prisma = makePackingPrisma({
      id: 'ord-pack-1',
      code: '59C500',
      status: 'IN_PROGRESS',
      currentStage: 'QC_PACK',
      targetQuantity: 1,
      productId: 'prod-1',
      targetWarehouseId: 'wh-1',
      customRoute: ['SAW', 'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      cuttingListItems: [
        {
          id: 'child-row',
          partName: 'کلاف چپ',
          quantity: 1,
          partKind: 'COMPONENT',
          currentStationCode: 'ASSM',
          status: 'CONSUMED_IN_ASSEMBLY',
          completedStations: ['SAW', 'ASSM'],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C500-001',
              currentStationCode: 'ASSM',
              status: 'CONSUMED_IN_ASSEMBLY',
              parentAssemblyBarcode: '59C500-003',
              completedStations: ['SAW', 'ASSM'],
            },
          ],
        },
        {
          id: 'scrapped-row',
          partName: 'مغزی آسیب‌دیده',
          quantity: 1,
          partKind: 'COMPONENT',
          currentStationCode: 'CNC',
          status: 'SCRAPPED',
          completedStations: [],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C500-002',
              currentStationCode: 'CNC',
              status: 'SCRAPPED',
              supersededByRemake: true,
              replacedByPieceBarcode: '59C500-004',
            },
          ],
        },
        {
          id: 'sub-asm-row',
          partName: 'درب تمام‌چوب مونتاژشده',
          quantity: 1,
          partKind: 'SUB_ASSEMBLY',
          currentStationCode: 'QC_PACK',
          status: 'ACCEPTED',
          completedStations: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT'],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C500-003',
              currentStationCode: 'QC_PACK',
              status: 'ACCEPTED',
              completedStations: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT'],
            },
          ],
        },
      ],
    });
    const stock: any = { execute: jest.fn(async () => ({ inventoryLogId: 'inv-log-1' })) };
    const packing = new WorkshopPackingService(prisma, stock);

    const res = await packing.finish(
      'ord-pack-1',
      { stationCode: 'QC_PACK', packedPieces: ['sub-asm-row-1'] },
      user,
    );
    expect(res).toEqual({ completed: true, pending: [] });

    // قطعه فرزند CONSUMED_IN_ASSEMBLY و قطعه اسقاط جایگزین‌شده نباید به READY_FOR_DELIVERY / ACCEPTED تغییر داده شوند
    const childAfter = prisma._itemsById.get('child-row');
    expect(childAfter.status).toBe('CONSUMED_IN_ASSEMBLY');
    expect(childAfter.currentStationCode).toBe('ASSM');
    expect(childAfter.pieceStatuses[0].status).toBe('CONSUMED_IN_ASSEMBLY');
    expect(childAfter.pieceStatuses[0].parentAssemblyBarcode).toBe('59C500-003');

    const scrappedAfter = prisma._itemsById.get('scrapped-row');
    expect(scrappedAfter.status).toBe('SCRAPPED');
    expect(scrappedAfter.currentStationCode).toBe('CNC');
    expect(scrappedAfter.pieceStatuses[0].status).toBe('SCRAPPED');
    expect(scrappedAfter.pieceStatuses[0].supersededByRemake).toBe(true);

    // زیرمجموعه فعال به READY_FOR_DELIVERY می‌رود
    const asmAfter = prisma._itemsById.get('sub-asm-row');
    expect(asmAfter.status).toBe('ACCEPTED');
    expect(asmAfter.currentStationCode).toBe('READY_FOR_DELIVERY');
    expect(asmAfter.pieceStatuses[0].currentStationCode).toBe('READY_FOR_DELIVERY');
  });

  it('still blocks finish() when an active SUB_ASSEMBLY or active replacement piece has not reached QC_PACK', async () => {
    const prisma = makePackingPrisma({
      id: 'ord-pack-2',
      code: '59C501',
      status: 'IN_PROGRESS',
      currentStage: 'TRIM',
      targetQuantity: 1,
      productId: 'prod-1',
      targetWarehouseId: 'wh-1',
      customRoute: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      cuttingListItems: [
        {
          id: 'child-row',
          partName: 'کلاف چپ',
          quantity: 1,
          partKind: 'COMPONENT',
          currentStationCode: 'ASSM',
          status: 'CONSUMED_IN_ASSEMBLY',
          completedStations: ['ASSM'],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C501-001',
              currentStationCode: 'ASSM',
              status: 'CONSUMED_IN_ASSEMBLY',
              parentAssemblyBarcode: '59C501-002',
            },
          ],
        },
        {
          id: 'sub-asm-row',
          partName: 'درب مونتاژشده',
          quantity: 1,
          partKind: 'SUB_ASSEMBLY',
          currentStationCode: 'TRIM',
          status: 'ACCEPTED',
          completedStations: ['ASSM', 'VENEER_PRESS'],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C501-002',
              currentStationCode: 'TRIM',
              status: 'ACCEPTED',
              completedStations: ['ASSM', 'VENEER_PRESS'],
            },
          ],
        },
        {
          id: 'replacement-row',
          partName: 'مغزی جایگزین',
          quantity: 1,
          partKind: 'COMPONENT',
          currentStationCode: 'CNC',
          status: 'PENDING',
          completedStations: [],
          replacesPieceBarcode: '59C501-000',
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C501-003',
              currentStationCode: 'CNC',
              status: 'PENDING',
            },
          ],
        },
      ],
    });
    const stock: any = { execute: jest.fn() };
    const packing = new WorkshopPackingService(prisma, stock);

    const res = await packing.finish(
      'ord-pack-2',
      { stationCode: 'QC_PACK', packedPieces: ['sub-asm-row-1', 'replacement-row-1'] },
      user,
    );
    expect(res.completed).toBe(false);
    expect(res.pending.map((p: any) => p.name)).toEqual([
      'درب مونتاژشده',
      'مغزی جایگزین',
    ]);
    expect(stock.execute).not.toHaveBeenCalled();
  });

  it('blocks finish() when a piece status is MANAGER_REVIEW (QC escalation lock)', async () => {
    const prisma = makePackingPrisma({
      id: 'ord-pack-3',
      code: '59C502',
      status: 'IN_PROGRESS',
      currentStage: 'QC_PACK',
      targetQuantity: 1,
      productId: 'prod-1',
      targetWarehouseId: 'wh-1',
      customRoute: ['SAW', 'QC_PACK'],
      cuttingListItems: [
        {
          id: 'row-mgr-1',
          partName: 'درب نیازمند نظر مدیر',
          quantity: 1,
          partKind: 'COMPONENT',
          currentStationCode: 'QC_PACK',
          status: 'MANAGER_REVIEW',
          completedStations: ['SAW'],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C502-001',
              currentStationCode: 'QC_PACK',
              status: 'MANAGER_REVIEW',
              completedStations: ['SAW'],
            },
          ],
        },
      ],
    });
    const stock: any = { execute: jest.fn() };
    const packing = new WorkshopPackingService(prisma, stock);

    const res = await packing.finish(
      'ord-pack-3',
      { stationCode: 'QC_PACK', packedPieces: ['row-mgr-1-1'] },
      user,
    );
    expect(res.completed).toBe(false);
    expect(res.pending).toEqual([
      expect.objectContaining({
        name: 'درب نیازمند نظر مدیر',
        reason: 'نیازمند رفع نقص',
      }),
    ]);
    expect(stock.execute).not.toHaveBeenCalled();
  });
});
