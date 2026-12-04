import { WoodIndustryService } from './wood-industry.service';

describe('Workshop release and station queue', () => {
  it('keeps a missing bill of materials pending without inventing a stock requirement', async () => {
    const prisma = {
      billOfMaterials: { findUnique: jest.fn().mockResolvedValue({ quantity: 1, items: [] }) },
      inventory: { groupBy: jest.fn() },
    };
    expect(await new WoodIndustryService(prisma as any, { post: jest.fn() } as any).checkBomStock('bom', 1))
      .toMatchObject({ feasibilityStatus: 'PENDING_SPECIFICATIONS', materials: [] });
    expect(prisma.inventory.groupBy).not.toHaveBeenCalled();
  });

  it('compares scaled material demand with stock for the same product and warehouse', async () => {
    const item = { materialId: 'sheet', quantity: 5, unit: 'ورق', scrapPercentage: 10, material: { name: 'MDF', unit: 'ورق' } };
    const prisma = {
      billOfMaterials: { findUnique: jest.fn().mockResolvedValue({ quantity: 2, items: [item, item] }) },
      inventory: { groupBy: jest.fn().mockResolvedValue([{ productId: 'sheet', _sum: { quantity: 20 } }]) },
    };
    const result = await new WoodIndustryService(prisma as any, { post: jest.fn() } as any).checkBomStock('bom', 4, 'warehouse');
    expect(result).toMatchObject({ hasShortage: true, materials: [{ requiredQty: 22, stockQty: 20, shortageQty: 2 }] });
    expect(prisma.inventory.groupBy.mock.calls[0][0].where).toMatchObject({
      productId: { in: ['sheet'] }, location: { warehouseId: 'warehouse' },
    });
  });
  it('keeps orders awaiting measurement out of production even with manager approval', async () => {
    const prisma = {
      productionOrder: { findUnique: jest.fn().mockResolvedValue({ id: 'order', status: 'DRAFT', initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT' } }) },
      $transaction: jest.fn(),
    };
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any);
    await expect(service.authorizeProductionRelease('order', { authorizedBy: 'manager' }, { role: 'ADMIN' })).rejects.toThrow('اندازه‌ها');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it.each([{ customRoute: [] }, { customRoute: ['SAW'] }])('blocks release when the route has no configured stations (%j)', async ({customRoute}) => {
    const order = { id: 'order', status: 'DRAFT', customRoute };
    const tx = { workstation: { findMany: jest.fn().mockResolvedValue([]) }, productionOrder: { updateMany: jest.fn() } };
    const prisma = { productionOrder: { findUnique: jest.fn().mockResolvedValue(order) }, $transaction: (fn: any) => fn(tx) };
    await expect(new WoodIndustryService(prisma as any, { post: jest.fn() } as any).authorizeProductionRelease('order', { authorizedBy: 'manager' }, { role: 'ADMIN' })).rejects.toThrow('مسیر سفارش');
    expect(tx.productionOrder.updateMany).not.toHaveBeenCalled();
  });
  it('commits the shortage reconciliation and leaves the order in draft', async () => {
    const order = { id: 'order', code: 'W', status: 'DRAFT', customRoute: ['SAW'] };
    const tx = { workstation: { findMany: async () => [{ code: 'SAW' }] }, productionOrder: { updateMany: jest.fn() } };
    let committed = false;
    const prisma = { productionOrder: { findUnique: async () => order }, $transaction: async (callback: any) => {
      const result = await callback(tx);
      committed = true;
      return result;
    } };
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any);
    jest.spyOn(service, 'reserveForStart').mockResolvedValue({ warehouseId: 'wh', feasibilityStatus: 'REQUIRES_PURCHASE', hasShortage: true, materials: [] });
    await expect(service.authorizeProductionRelease('order', { authorizedBy: 'admin' }, { role: 'ADMIN' })).rejects.toThrow('کسری');
    expect(committed).toBe(true);
    expect(tx.productionOrder.updateMany).not.toHaveBeenCalled();
  });
  it('releases to the first route station and notifies its assigned operator', async () => {
    const order = { id: 'order', code: 'TEST', status: 'DRAFT', customRoute: ['CNC', 'PAINT'], currentStage: 'CUTTING', projectTitle: 'Test door', notes: null };
    const tx = {
      productionOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'IN_PROGRESS', currentStage: 'CNC' }) },
      cuttingListItem: {
        findMany: jest.fn().mockResolvedValue([{ id: 'row', currentStationCode: 'SAW', pieceStatuses: [{ index: 1, pieceBarcode: 'piece-1', currentStationCode: 'SAW', status: 'PENDING' }] }]),
        update: jest.fn(),
      },
      workstation: { findMany: jest.fn().mockResolvedValue([{ code: 'CNC' }, { code: 'PAINT' }]), findFirst: jest.fn().mockResolvedValue({ name: 'CNC', assignedUserId: 'operator' }) },
      productionStageUpdate: { create: jest.fn() },
      staffNotification: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { productionOrder: { findUnique: jest.fn().mockResolvedValue(order) }, $transaction: jest.fn((callback) => callback(tx)) };
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any);
    jest.spyOn(service, 'reserveForStart').mockResolvedValue({ warehouseId: 'wh', feasibilityStatus: 'READY_FOR_PRODUCTION', hasShortage: false, materials: [] });
    await service.authorizeProductionRelease('order', { authorizedBy: 'manager', reason: 'Approved credit' }, { role: 'ADMIN', username: 'manager' });
    expect(tx.productionOrder.updateMany.mock.calls[0][0].data.currentStage).toBe('CNC');
    expect(tx.cuttingListItem.update.mock.calls[0][0].data.pieceStatuses[0]).toMatchObject({ pieceBarcode: 'piece-1', currentStationCode: 'CNC' });
    expect(tx.staffNotification.create.mock.calls[0][0].data.recipientId).toBe('operator');
    prisma.productionOrder.findUnique.mockResolvedValue({ ...order, status: 'IN_PROGRESS' });
    await service.authorizeProductionRelease('order', { authorizedBy: 'manager' }, { role: 'ADMIN' });
    expect(tx.staffNotification.create).toHaveBeenCalledTimes(1);
  });

  it('includes a piece at the requested station even when the order is elsewhere', async () => {
    const order = { currentStage: 'SAW', createdAt: new Date(), customRoute: ['SAW', 'CNC'], cuttingListItems: [{ id: 'part', currentStationCode: 'SAW', pieceStatuses: [{ index: 1, currentStationCode: 'SAW' }, { index: 2, currentStationCode: 'CNC' }] }] };
    const prisma = { workstation: { findUnique: jest.fn().mockResolvedValue(null) }, productionOrder: { findMany: jest.fn().mockResolvedValue([order]) } };
    const result = await new WoodIndustryService(prisma as any, { post: jest.fn() } as any).getStationQueue('CNC');
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].cuttingListItems[0].pieceStatuses).toEqual([{ index: 2, currentStationCode: 'CNC' }]);
    expect(prisma.productionOrder.findMany.mock.calls[0][0].where.status.in).not.toContain('DRAFT');
  });
});
