import { WoodIndustryService } from './wood-industry.service';

describe('Workshop release and station queue', () => {
  it('keeps a missing bill of materials pending without inventing a stock requirement', async () => {
    const prisma = {
      billOfMaterials: { findUnique: jest.fn().mockResolvedValue({ quantity: 1, items: [] }) },
      inventory: { groupBy: jest.fn() },
    };
    expect(await new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any).checkBomStock('bom', 1))
      .toMatchObject({ feasibilityStatus: 'PENDING_SPECIFICATIONS', materials: [] });
    expect(prisma.inventory.groupBy).not.toHaveBeenCalled();
  });

  it('compares scaled material demand with stock for the same product and warehouse', async () => {
    const item = { materialId: 'sheet', quantity: 5, unit: 'ورق', scrapPercentage: 10, material: { name: 'MDF', unit: 'ورق' } };
    const prisma = {
      billOfMaterials: { findUnique: jest.fn().mockResolvedValue({ quantity: 2, items: [item, item] }) },
      inventory: { groupBy: jest.fn().mockResolvedValue([{ productId: 'sheet', _sum: { quantity: 20 } }]) },
    };
    const result = await new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any).checkBomStock('bom', 4, 'warehouse');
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
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);
    await expect(service.authorizeProductionRelease('order', { authorizedBy: 'manager' }, { role: 'ADMIN' })).rejects.toThrow('اندازه‌ها');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it.each([{ customRoute: [] }, { customRoute: ['SAW'] }])('blocks release when the route has no configured stations (%j)', async ({customRoute}) => {
    const order = { id: 'order', status: 'DRAFT', customRoute };
    const tx = { workstation: { findMany: jest.fn().mockResolvedValue([]) }, productionOrder: { updateMany: jest.fn() } };
    const prisma = { productionOrder: { findUnique: jest.fn().mockResolvedValue(order) }, $transaction: (fn: any) => fn(tx) };
    await expect(new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any).authorizeProductionRelease('order', { authorizedBy: 'manager' }, { role: 'ADMIN' })).rejects.toThrow('مسیر سفارش');
    expect(tx.productionOrder.updateMany).not.toHaveBeenCalled();
  });
  it('releases to the workshop with shortages and reports them without throwing', async () => {
    const order = { id: 'order', code: 'W', status: 'DRAFT', customRoute: ['SAW'] };
    const tx = {
      workstation: { findMany: async () => [{ code: 'SAW' }], findFirst: async () => null },
      productionOrder: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'IN_PROGRESS' }),
      },
      cuttingListItem: { findMany: async () => [], count: async () => 0 },
      productionStageUpdate: { create: async () => ({}) },
      staffNotification: { create: async () => ({}), createMany: async () => ({}) },
    };
    let committed = false;
    const prisma = { productionOrder: { findUnique: async () => order }, $transaction: async (callback: any) => {
      const result = await callback(tx);
      committed = true;
      return result;
    } };
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);
    jest.spyOn(service, 'reserveForStart').mockResolvedValue({
      warehouseId: 'wh', feasibilityStatus: 'REQUIRES_PURCHASE', hasShortage: true,
      materials: [{ productId: 'sheet', materialName: 'MDF', unit: 'ورق', requiredQty: 10, stockQty: 4, shortageQty: 6 }],
    } as any);

    const result = await service.authorizeProductionRelease('order', { authorizedBy: 'admin' }, { role: 'ADMIN' });

    expect(committed).toBe(true);
    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'order', status: 'DRAFT' },
      data: expect.objectContaining({ status: 'IN_PROGRESS' }),
    }));
    expect(result).toMatchObject({
      status: 'IN_PROGRESS',
      shortageReport: {
        hasShortage: true,
        cutlistPending: true,
        materials: [expect.objectContaining({ materialName: 'MDF', shortageQty: 6 })],
      },
    });
  });
  it('releases to the first route station and notifies its assigned operator', async () => {
    const order = { id: 'order', code: 'TEST', status: 'DRAFT', customRoute: ['CNC', 'PAINT'], currentStage: 'CUTTING', projectTitle: 'Test door', notes: null };
    const tx = {
      productionOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findUniqueOrThrow: jest.fn().mockResolvedValue({ ...order, status: 'IN_PROGRESS', currentStage: 'CNC' }) },
      cuttingListItem: {
        findMany: jest.fn().mockResolvedValue([{ id: 'row', currentStationCode: 'SAW', pieceStatuses: [{ index: 1, pieceBarcode: 'piece-1', currentStationCode: 'SAW', status: 'PENDING' }] }]),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      workstation: { findMany: jest.fn().mockResolvedValue([{ code: 'CNC' }, { code: 'PAINT' }]), findFirst: jest.fn().mockResolvedValue({ name: 'CNC', assignedUserId: 'operator' }) },
      productionStageUpdate: { create: jest.fn() },
      staffNotification: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { productionOrder: { findUnique: jest.fn().mockResolvedValue(order) }, $transaction: jest.fn((callback) => callback(tx)) };
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);
    jest.spyOn(service, 'reserveForStart').mockResolvedValue({ warehouseId: 'wh', feasibilityStatus: 'READY_FOR_PRODUCTION', hasShortage: false, materials: [] });
    await service.authorizeProductionRelease('order', { authorizedBy: 'manager', reason: 'Approved credit' }, { role: 'ADMIN', username: 'manager' });
    expect(tx.productionOrder.updateMany.mock.calls[0][0].data.currentStage).toBe('CNC');
    expect(tx.cuttingListItem.update.mock.calls[0][0].data.pieceStatuses[0]).toMatchObject({ pieceBarcode: 'piece-1', currentStationCode: 'CNC' });
    expect(tx.staffNotification.create.mock.calls[0][0].data.recipientId).toBe('operator');
    prisma.productionOrder.findUnique.mockResolvedValue({ ...order, status: 'IN_PROGRESS' });
    await service.authorizeProductionRelease('order', { authorizedBy: 'manager' }, { role: 'ADMIN' });
    expect(tx.staffNotification.create).toHaveBeenCalledTimes(1);
  });

  it('checks release stock read-only without creating reservations, moves or deductions', async () => {
    const db = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      productionOrder: { update: jest.fn() },
      productionMaterialIssue: { create: jest.fn(), update: jest.fn() },
      inventoryLog: { create: jest.fn() },
    };
    const service = new WoodIndustryService({} as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);
    jest.spyOn(service, 'syncOrderShortages').mockResolvedValue({
      warehouseId: 'wh', feasibilityStatus: 'REQUIRES_PURCHASE', hasShortage: true, materials: [],
    } as any);

    const result = await service.inspectOrderForRelease(db as any, {
      id: 'order', code: 'W', warehouseId: 'wh', bomId: 'bom', targetQuantity: 1,
    });

    expect(result.hasShortage).toBe(true);
    expect(db.productionMaterialIssue.create).not.toHaveBeenCalled();
    expect(db.productionMaterialIssue.update).not.toHaveBeenCalled();
    expect(db.inventoryLog.create).not.toHaveBeenCalled();
    expect(db.productionOrder.update).not.toHaveBeenCalled();
  });

  it('lets an earlier due order consume shared stock before the current order', async () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const current = {
      id: 'current', code: 'C', bomId: 'bom', targetQuantity: 10, warehouseId: 'wh',
      priority: 1, dueDate: new Date('2026-12-10T00:00:00Z'), createdAt: now,
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
    };
    const prisma = {
      productionOrder: {
        findUnique: jest.fn().mockResolvedValue(current),
        findMany: jest.fn().mockResolvedValue([
          { id: 'due-first', bomId: 'bom', targetQuantity: 10, priority: 1, dueDate: new Date('2026-12-05T00:00:00Z'), createdAt: now },
          { id: 'due-later', bomId: 'bom', targetQuantity: 10, priority: 1, dueDate: new Date('2026-12-20T00:00:00Z'), createdAt: now },
        ]),
      },
      warehouse: { findFirst: jest.fn() },
      billOfMaterials: {
        findUnique: jest.fn().mockResolvedValue({
          quantity: 1,
          items: [{ materialId: 'sheet', quantity: 5, unit: 'ورق', scrapPercentage: 0, material: { name: 'MDF', unit: 'ورق' } }],
        }),
        findMany: jest.fn().mockResolvedValue([
          { id: 'bom', quantity: 1, items: [{ materialId: 'sheet', quantity: 5, scrapPercentage: 0 }] },
        ]),
      },
      inventory: { groupBy: jest.fn().mockResolvedValue([{ productId: 'sheet', _sum: { quantity: 60 } }]) },
      productionMaterialIssue: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    const service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);

    const result = await service.checkOrderMaterialsFeasibility('current');

    expect(result.materials[0]).toMatchObject({
      requiredQty: 50,
      totalStockQty: 60,
      competingDemandQty: 50,
      stockQty: 10,
      shortageQty: 40,
      status: 'SHORTAGE',
    });
  });

  it('uses the configured shortage notification recipients before role defaults', async () => {
    const previous = process.env.SHORTAGE_NOTIFICATION_USER_IDS;
    process.env.SHORTAGE_NOTIFICATION_USER_IDS = 'user-1,user-2';
    try {
      const db = {
        shopSettings: { findUnique: jest.fn().mockResolvedValue({ shortageNotificationUserIds: [] }) },
        user: { findMany: jest.fn().mockResolvedValue([{ id: 'user-1' }, { id: 'user-2' }]) },
      };
      const service = new WoodIndustryService({} as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);

      const recipients = await (service as any).resolveShortageRecipients(db);

      expect(recipients).toEqual([{ id: 'user-1' }, { id: 'user-2' }]);
      expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['user-1', 'user-2'] } }),
      }));
    } finally {
      if (previous === undefined) delete process.env.SHORTAGE_NOTIFICATION_USER_IDS;
      else process.env.SHORTAGE_NOTIFICATION_USER_IDS = previous;
    }
  });

  it('prefers the manager-selected shortage recipients over env and role defaults', async () => {
    const previous = process.env.SHORTAGE_NOTIFICATION_USER_IDS;
    process.env.SHORTAGE_NOTIFICATION_USER_IDS = 'env-user';
    try {
      const db = {
        shopSettings: { findUnique: jest.fn().mockResolvedValue({ shortageNotificationUserIds: ['saved-1', 'saved-2'] }) },
        user: { findMany: jest.fn().mockResolvedValue([{ id: 'saved-1' }, { id: 'saved-2' }]) },
      };
      const service = new WoodIndustryService({} as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);

      const recipients = await (service as any).resolveShortageRecipients(db);

      expect(recipients).toEqual([{ id: 'saved-1' }, { id: 'saved-2' }]);
      expect(db.user.findMany).toHaveBeenCalledTimes(1);
      expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['saved-1', 'saved-2'] } }),
      }));
    } finally {
      if (previous === undefined) delete process.env.SHORTAGE_NOTIFICATION_USER_IDS;
      else process.env.SHORTAGE_NOTIFICATION_USER_IDS = previous;
    }
  });

  it('recomputes open order shortages later without inventing inventory movements', async () => {
    const prisma: any = {
      productionOrder: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'ready', initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' } },
          { id: 'design', initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT' } },
        ]),
        findUnique: jest.fn().mockResolvedValue({ id: 'ready', code: 'R', bomId: 'bom', targetQuantity: 1, warehouseId: 'wh' }),
      },
      $transaction: (fn: any) => fn(prisma),
    };
    const service = new WoodIndustryService(prisma, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);
    const sync = jest.spyOn(service, 'syncOrderShortages').mockResolvedValue({ warehouseId: 'wh', feasibilityStatus: 'REQUIRES_PURCHASE', hasShortage: true, materials: [] } as any);

    const result = await service.reconcileAllOrderShortages();

    expect(result).toEqual({ checked: 2, reconciled: 1, skipped: 1 });
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('includes a piece at the requested station even when the order is elsewhere', async () => {
    const order = { currentStage: 'SAW', createdAt: new Date(), customRoute: ['SAW', 'CNC'], cuttingListItems: [{ id: 'part', currentStationCode: 'SAW', pieceStatuses: [{ index: 1, currentStationCode: 'SAW' }, { index: 2, currentStationCode: 'CNC' }] }] };
    const prisma = { workstation: { findUnique: jest.fn().mockResolvedValue(null) }, productionOrder: { findMany: jest.fn().mockResolvedValue([order]) } };
    const result = await new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any).getStationQueue('CNC');
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].cuttingListItems[0].pieceStatuses).toEqual([{ index: 2, currentStationCode: 'CNC' }]);
    expect(prisma.productionOrder.findMany.mock.calls[0][0].where.status.in).not.toContain('DRAFT');
  });
});
