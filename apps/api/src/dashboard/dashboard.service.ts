import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** داشبورد مدیریتی زنده — یک endpoint که همه‌ی KPIهای حیاتی را یک‌جا می‌دهد. */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private isMachinePlanDue(
    plan: { intervalType: string; intervalAmount: number; lastDoneAt?: Date | null; lastDoneUsage?: number | null },
    currentUsage: number,
    now: Date,
  ): boolean {
    if (plan.intervalType === 'USAGE') {
      const base = plan.lastDoneUsage ?? 0;
      return Math.max(0, currentUsage - base) >= plan.intervalAmount;
    }
    const base =
      (plan.lastDoneAt ? new Date(plan.lastDoneAt) : null)?.getTime() ??
      now.getTime();
    return now.getTime() - base >= plan.intervalAmount * 86_400_000;
  }

  async adminDashboard() {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      salesToday,
      ordersInProgress,
      machinesDown,
      openWorkOrders,
      openShortages,
      dueMachinePlans,
      dueToolPlans,
      expiringLots,
      lowStock,
    ] = await Promise.all([
      this.prisma.saleInvoice.aggregate({
        where: { createdAt: { gte: todayStart }, status: { not: 'CANCELLED' } },
        _count: { id: true },
        _sum: { total: true },
      }),
      this.prisma.productionOrder.count({ where: { status: 'IN_PROGRESS' } }),
      this.prisma.machine.count({ where: { status: { in: ['DOWN', 'MAINTENANCE'] } } }),
      this.prisma.machineWorkOrder.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } } }),
      this.prisma.productShortage.count({ where: { status: 'OPEN' } }),
      this.prisma.machineServicePlan.findMany({
        where: { active: true },
        include: { machine: { select: { id: true, code: true, name: true, currentUsage: true } } },
      }),
      this.prisma.toolMaintenance.findMany({
        where: { active: true },
        include: { tool: { select: { id: true, code: true, name: true, currentUsage: true } } },
      }),
      this.prisma.inventoryLot.findMany({
        where: { expiryDate: { not: null, lte: new Date(now.getTime() + 30 * 86_400_000) } },
        orderBy: { expiryDate: 'asc' },
        take: 10,
        include: { product: { select: { id: true, name: true } } },
      }),
      this.lowStockCount(),
    ]);

    const dueMachines = dueMachinePlans.filter((p) =>
      this.isMachinePlanDue(p, p.machine.currentUsage, now),
    );
    const dueTools = dueToolPlans.filter((p) => this.isMachinePlanDue(p, p.tool.currentUsage, now));

    return {
      at: now.toISOString(),
      salesToday: {
        count: salesToday._count?.id ?? 0,
        total: salesToday._sum?.total ?? 0,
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
  private async lowStockCount() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true, minStock: { gt: 0 } },
      select: { id: true, minStock: true },
    });
    if (products.length === 0) return 0;

    const groups = await this.prisma.inventory.groupBy({
      by: ['productId'],
      where: { productId: { in: products.map((p) => p.id) } },
      _sum: { quantity: true },
    });
    const stockMap = new Map(groups.map((g) => [g.productId, g._sum.quantity ?? 0]));

    return products.filter((p) => (stockMap.get(p.id) ?? 0) < p.minStock).length;
  }
}
