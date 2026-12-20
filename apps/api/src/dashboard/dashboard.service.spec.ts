import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { startOfTehranDay } from '../common/tehran-day';

describe('DashboardService (07.09-F04)', () => {
  function makePrismaMock() {
    return {
      saleInvoice: {
        aggregate: jest.fn().mockResolvedValue({
          _count: { id: 0 },
          _sum: { subtotal: 0, discount: 0, financeCharge: 0, total: 0 },
        }),
      },
      saleReturn: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { refundAmount: 0 },
        }),
      },
      productionOrder: { count: jest.fn().mockResolvedValue(0) },
      machine: { count: jest.fn().mockResolvedValue(0) },
      machineWorkOrder: { count: jest.fn().mockResolvedValue(0) },
      productShortage: { count: jest.fn().mockResolvedValue(0) },
      machineServicePlan: { findMany: jest.fn().mockResolvedValue([]) },
      toolMaintenance: { findMany: jest.fn().mockResolvedValue([]) },
      inventoryLot: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      product: { findMany: jest.fn().mockResolvedValue([]) },
      inventory: { groupBy: jest.fn().mockResolvedValue([]) },
    };
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('07.09-F04: separates DB expiringLotsCount (15) from display limit 10 (expiringLots)', async () => {
    const prisma = makePrismaMock();
    const tenLots = Array.from({ length: 10 }, (_, idx) => ({
      id: `lot-${idx + 1}`,
      lotNumber: `L-${idx + 1}`,
      expiryDate: new Date('2026-05-10T00:00:00.000Z'),
      quantity: 5,
      product: { id: `prod-${idx + 1}`, name: `کالا ${idx + 1}` },
    }));
    prisma.inventoryLot.findMany.mockResolvedValue(tenLots);
    prisma.inventoryLot.count.mockResolvedValue(15);

    const service = new DashboardService(prisma as any);
    const res = await service.adminDashboard();

    expect(res.expiringLots).toHaveLength(10);
    expect((res as any).expiringLotsCount).toBe(15);
    expect(prisma.inventoryLot.count).toHaveBeenCalledTimes(1);
    expect(prisma.inventoryLot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10 }),
    );
  });

  it('07.09-F04: uses Tehran day boundary (21:00Z = 00:30 Tehran -> todayStart is 20:30Z) via tehran-day.ts', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-05-01T21:00:00.000Z'));
    const prisma = makePrismaMock();
    const service = new DashboardService(prisma as any);

    await service.adminDashboard();

    const expectedTodayStart = startOfTehranDay(new Date('2026-05-01T21:00:00.000Z'));
    expect(expectedTodayStart.toISOString()).toBe('2026-05-01T20:30:00.000Z');
    expect(prisma.saleInvoice.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: { gte: expectedTodayStart },
        }),
      }),
    );
    expect(prisma.saleReturn.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: { gte: expectedTodayStart },
        }),
      }),
    );
  });

  it('07.09-F04: treats scheduled service plans with lastDoneAt=null as due based on createdAt and clarifies gross vs net today sales', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-05-10T10:00:00.000Z'));
    const prisma = makePrismaMock();
    prisma.saleInvoice.aggregate.mockResolvedValue({
      _count: { id: 3 },
      _sum: { subtotal: 1_000_000, discount: 100_000, financeCharge: 50_000, total: 950_000 },
    });
    prisma.saleReturn.aggregate.mockResolvedValue({
      _sum: { refundAmount: 200_000 },
    });
    prisma.machineServicePlan.findMany.mockResolvedValue([
      {
        id: 'plan-due',
        title: 'سرویس ماهانه CNC',
        intervalType: 'DAYS',
        intervalAmount: 7,
        lastDoneAt: null,
        createdAt: new Date('2026-05-01T10:00:00.000Z'), // 9 days ago >= 7 days
        machine: { id: 'm-1', code: 'CNC-1', name: 'سی‌ان‌سی ۱', currentUsage: 0 },
      },
      {
        id: 'plan-not-due',
        title: 'سرویس جدید',
        intervalType: 'DAYS',
        intervalAmount: 7,
        lastDoneAt: null,
        createdAt: new Date('2026-05-08T10:00:00.000Z'), // 2 days ago < 7 days
        machine: { id: 'm-2', code: 'SAW-1', name: 'برش ۱', currentUsage: 0 },
      },
    ]);

    const service = new DashboardService(prisma as any);
    const res = await service.adminDashboard();

    expect(res.dueServiceCount).toBe(1);
    expect(res.dueServiceItems.map((i) => i.id)).toEqual(['plan-due']);
    expect(res.salesToday.count).toBe(3);
    expect(res.salesToday.total).toBe(750_000);
    expect((res.salesToday as any).grossTotal).toBe(950_000);
    expect((res.salesToday as any).returnsTotal).toBe(200_000);
  });

  it('07.09-F04: enforces WarehouseAccessService across shortages, expiringLots, lowStock, sales, returns and forwards req.user from controller', async () => {
    const prisma = makePrismaMock();
    prisma.product.findMany.mockResolvedValue([
      { id: 'p-1', minStock: 10 },
      { id: 'p-2', minStock: 10 },
    ]);
    prisma.inventory.groupBy.mockResolvedValue([
      { productId: 'p-1', _sum: { quantity: 12 } }, // above minStock in wh-1
      { productId: 'p-2', _sum: { quantity: 3 } }, // below minStock in wh-1
    ]);

    const warehouseAccess = {
      resolveAllowedWarehouseIds: jest.fn().mockResolvedValue(['wh-1']),
    };
    const service = new DashboardService(prisma as any, warehouseAccess as any);
    const controller = new DashboardController(service);

    const actor = { userId: 'mgr-wh1', role: 'MANAGER' };
    const res = await controller.admin({ user: actor });

    expect(warehouseAccess.resolveAllowedWarehouseIds).toHaveBeenCalledWith(actor);
    expect(prisma.saleInvoice.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ warehouseId: { in: ['wh-1'] } }),
      }),
    );
    expect(prisma.saleReturn.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ warehouseId: { in: ['wh-1'] } }),
      }),
    );
    expect(prisma.productShortage.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ warehouseId: { in: ['wh-1'] } }),
      }),
    );
    expect(prisma.inventoryLot.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { warehouseId: { in: ['wh-1'] } },
            { warehouseId: null, location: { warehouseId: { in: ['wh-1'] } } },
          ],
        }),
      }),
    );
    expect(prisma.inventory.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          location: { warehouseId: { in: ['wh-1'] } },
        }),
      }),
    );
    expect(res.lowStockCount).toBe(1);
  });

  it('07.09-F11: evaluates USAGE maintenance plans (machines + tools), zero-warehouse scope, and subtotal-missing fallback', async () => {
    const prisma = makePrismaMock();
    prisma.saleInvoice.aggregate.mockResolvedValue({
      _count: { id: 2 },
      _sum: { subtotal: undefined, discount: undefined, financeCharge: 0, total: 800_000 },
    });
    prisma.saleReturn.aggregate.mockResolvedValue({ _sum: { refundAmount: 100_000 } });
    prisma.machineServicePlan.findMany.mockResolvedValue([
      {
        id: 'm-usage-due',
        title: 'تعویض روغن اسپیندل',
        intervalType: 'USAGE',
        intervalAmount: 50,
        lastDoneUsage: 100,
        machine: { id: 'm1', code: 'CNC-1', name: 'سی‌ان‌سی', currentUsage: 160 },
      },
      {
        id: 'm-usage-ok',
        title: 'بازبینی تسمه',
        intervalType: 'USAGE',
        intervalAmount: 100,
        lastDoneUsage: 100,
        machine: { id: 'm2', code: 'CNC-2', name: 'سی‌ان‌سی ۲', currentUsage: 140 },
      },
    ]);
    prisma.toolMaintenance.findMany.mockResolvedValue([
      {
        id: 't-usage-due',
        title: 'تیزکاری تیغ برش',
        intervalType: 'USAGE',
        intervalAmount: 20,
        lastDoneUsage: null,
        tool: { id: 't1', code: 'BLD-1', name: 'تیغ ۳۰۰', currentUsage: 25 },
      },
    ]);
    prisma.product.findMany.mockResolvedValue([{ id: 'p-1', minStock: 5 }]);
    prisma.inventory.groupBy.mockResolvedValue([]);

    const warehouseAccess = {
      resolveAllowedWarehouseIds: jest.fn().mockResolvedValue([]),
    };
    const service = new DashboardService(prisma as any, warehouseAccess as any);
    const res = await service.adminDashboard({ userId: 'mgr-zero', role: 'MANAGER' });

    expect(res.salesToday.grossTotal).toBe(800_000);
    expect(res.salesToday.returnsTotal).toBe(100_000);
    expect(res.salesToday.total).toBe(700_000);
    expect(res.dueServiceCount).toBe(2);
    expect(res.dueServiceItems.map((i) => i.id)).toEqual(['m-usage-due', 't-usage-due']);
    expect(res.lowStockCount).toBe(1);
  });
});
