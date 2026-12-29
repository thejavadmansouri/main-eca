import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { startOfTehranDay } from '../common/tehran-day';
import {
  WarehouseAccessActor,
  WarehouseAccessService,
} from '../warehouses/warehouse-access.service';

/** داشبورد مدیریتی زنده — یک endpoint که همه‌ی KPIهای حیاتی را یک‌جا می‌دهد. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly warehouseAccess?: WarehouseAccessService,
  ) {}

  private isMachinePlanDue(
    plan: {
      intervalType: string;
      intervalAmount: number;
      lastDoneAt?: Date | null;
      lastDoneUsage?: number | null;
      createdAt?: Date | null;
    },
    currentUsage: number,
    now: Date,
  ): boolean {
    if (plan.intervalType === 'USAGE') {
      const base = plan.lastDoneUsage ?? 0;
      return Math.max(0, currentUsage - base) >= plan.intervalAmount;
    }
    const baseDate = plan.lastDoneAt ?? plan.createdAt;
    if (!baseDate) return false;
    return now.getTime() - new Date(baseDate).getTime() >= plan.intervalAmount * 86_400_000;
  }

  async adminDashboard(actor?: WarehouseAccessActor | null) {
    const now = new Date();
    const todayStart = startOfTehranDay(now);
    const allowedWarehouseIds = this.warehouseAccess
      ? await this.warehouseAccess.resolveAllowedWarehouseIds(actor)
      : null;

    const warehouseFilter =
      allowedWarehouseIds !== null ? { warehouseId: { in: allowedWarehouseIds } } : {};
    const expiringLotsWhere = {
      quantity: { gt: 0 },
      expiryDate: { not: null, lte: new Date(now.getTime() + 30 * 86_400_000) },
      product: { isActive: true, deletedAt: null },
      ...(allowedWarehouseIds !== null
        ? {
            OR: [
              { warehouseId: { in: allowedWarehouseIds } },
              { warehouseId: null, location: { warehouseId: { in: allowedWarehouseIds } } },
            ],
          }
        : {}),
    };

    const [
      salesToday,
      returnsToday,
      ordersInProgress,
      machinesDown,
      openWorkOrders,
      openShortages,
      dueMachinePlans,
      dueToolPlans,
      expiringLots,
      expiringLotsCount,
      lowStock,
    ] = await Promise.all([
      this.prisma.saleInvoice.aggregate({
        where: { createdAt: { gte: todayStart }, status: { not: 'CANCELLED' }, ...warehouseFilter },
        _count: { id: true },
        _sum: { subtotal: true, discount: true, financeCharge: true, total: true },
      }),
      typeof (this.prisma as any).saleReturn?.aggregate === 'function'
        ? this.prisma.saleReturn.aggregate({
            where: { createdAt: { gte: todayStart }, ...warehouseFilter },
            _sum: { refundAmount: true },
          })
        : Promise.resolve({ _sum: { refundAmount: 0 } }),
      this.prisma.productionOrder.count({ where: { status: 'IN_PROGRESS' } }),
      this.prisma.machine.count({ where: { deletedAt: null, status: { in: ['DOWN', 'MAINTENANCE'] } } }),
      this.prisma.machineWorkOrder.count({ where: { machine: { deletedAt: null }, status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } } }),
      this.prisma.productShortage.count({ where: { status: 'OPEN', ...warehouseFilter } }),
      this.prisma.machineServicePlan.findMany({
        where: { active: true, machine: { deletedAt: null } },
        include: { machine: { select: { id: true, code: true, name: true, currentUsage: true } } },
      }),
      this.prisma.toolMaintenance.findMany({
        where: { active: true, tool: { deletedAt: null } },
        include: { tool: { select: { id: true, code: true, name: true, currentUsage: true } } },
      }),
      this.prisma.inventoryLot.findMany({
        where: expiringLotsWhere,
        orderBy: { expiryDate: 'asc' },
        take: 10,
        include: { product: { select: { id: true, name: true } } },
      }),
      typeof (this.prisma as any).inventoryLot?.count === 'function'
        ? this.prisma.inventoryLot.count({ where: expiringLotsWhere })
        : Promise.resolve(0),
      this.lowStockCount(allowedWarehouseIds),
    ]);

    const dueMachines = dueMachinePlans.filter((p) =>
      this.isMachinePlanDue(p, p.machine.currentUsage, now),
    );
    const dueTools = dueToolPlans.filter((p) => this.isMachinePlanDue(p, p.tool.currentUsage, now));

    const grossToday =
      salesToday._sum?.subtotal !== undefined && salesToday._sum?.discount !== undefined
        ? (salesToday._sum.subtotal ?? 0) -
          (salesToday._sum.discount ?? 0) +
          (salesToday._sum.financeCharge ?? 0)
        : (salesToday._sum?.total ?? 0);
    const returnsAmountToday = returnsToday?._sum?.refundAmount ?? 0;
    const netToday = grossToday - returnsAmountToday;

    return {
      at: now.toISOString(),
      salesToday: {
        count: salesToday._count?.id ?? 0,
        total: netToday,
        grossTotal: grossToday,
        returnsTotal: returnsAmountToday,
      },
      ordersInProgress,
      machinesDown,
      openWorkOrders,
      openShortages,
      dueServiceCount: dueMachines.length + dueTools.length,
      dueServiceItems: [
        ...dueMachines.slice(0, 5).map((p) => ({
          kind: 'MACHINE' as const,
          id: p.id,
          title: p.title,
          target: `${p.machine.name} (${p.machine.code})`,
          link: `/admin/machines/${p.machine.id}`,
        })),
        ...dueTools.slice(0, 5).map((p) => ({
          kind: 'TOOL' as const,
          id: p.id,
          title: p.title,
          target: `${p.tool.name} (${p.tool.code})`,
          link: `/admin/wood-industry/tools/${p.tool.id}`,
        })),
      ],
      expiringLotsCount: Math.max(expiringLotsCount, expiringLots.length),
      expiringLots: expiringLots.map((lot) => ({
        id: lot.id,
        productName: lot.product.name,
        lotNumber: lot.lotNumber,
        expiryDate: lot.expiryDate,
        quantity: lot.quantity,
      })),
      lowStockCount: lowStock,
    };
  }

  /** کالاهایی که موجودی کلشان زیر حداقل است */
  private async lowStockCount(allowedWarehouseIds: string[] | null = null) {
    const products = await this.prisma.product.findMany({
      where: { isActive: true, deletedAt: null, minStock: { gt: 0 } },
      select: { id: true, minStock: true },
    });
    if (products.length === 0) return 0;

    const groups = await this.prisma.inventory.groupBy({
      by: ['productId'],
      where: {
        productId: { in: products.map((p) => p.id) },
        ...(allowedWarehouseIds !== null
          ? { location: { warehouseId: { in: allowedWarehouseIds } } }
          : {}),
      },
      _sum: { quantity: true },
    });
    const stockMap = new Map(groups.map((g) => [g.productId, g._sum.quantity ?? 0]));

    return products.filter((p) => (stockMap.get(p.id) ?? 0) < p.minStock).length;
  }
}
