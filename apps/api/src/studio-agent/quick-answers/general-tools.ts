import { Role } from '@prisma/client';
import { addDays, endOfDay, startOfDay } from 'date-fns-jalali';
import { convertMoney } from '../../common/money';
import { PrismaService } from '../../prisma/prisma.service';
import { LlmToolSchema } from '../providers/llm-provider.interface';
import { StudioToolActor } from '../studio-tools.service';

export const GENERAL_TOOL_DEFINITIONS: LlmToolSchema[] = [
  {
    name: 'erp_search_orders',
    description:
      'جستجوی سفارش‌های تولید و کارگاه بر اساس کد سفارش، نام مشتری، یا فیلتر سفارش‌های عقب‌افتاده.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'کد سفارش یا نام مشتری' },
        overdueOnly: {
          type: 'boolean',
          description: 'فقط سفارش‌های عقب‌افتاده برگردانده شود',
        },
        limit: { type: 'number', description: 'حداکثر تعداد نتیجه (۱ تا ۲۰)' },
      },
    },
  },
  {
    name: 'erp_get_appointments',
    description: 'دریافت قرارهای ملاقات و جلسات امروز، فردا یا هفته جاری.',
    parameters: {
      type: 'object',
      properties: {
        range: {
          type: 'string',
          enum: ['today', 'tomorrow', 'week'],
          description: 'بازه زمانی قرارها',
        },
        onlyMine: {
          type: 'boolean',
          description: 'فقط قرارهای خود کاربر فعلی',
        },
      },
    },
  },
  {
    name: 'erp_search_inventory',
    description: 'جستجوی موجودی کالا و ورق‌ها در انبار.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'نام، کد SKU، رنگ یا متریال کالا',
        },
        limit: { type: 'number' },
      },
      required: ['query'],
    },
  },
  {
    name: 'erp_get_customer_summary',
    description:
      'جستجوی مشتری و نمایش آخرین سفارش‌ها و مانده حساب (فقط برای مدیر/فروشنده).',
    parameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string', description: 'نام مشتری' },
      },
      required: ['customerName'],
    },
  },
  {
    name: 'erp_get_shortages_summary',
    description: 'فهرست کسری‌های باز انبار.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number' },
      },
    },
  },
];

export async function executeGeneralTool(
  toolName: string,
  args: Record<string, unknown>,
  prisma: PrismaService,
  actor: StudioToolActor,
): Promise<unknown> {
  if (toolName === 'erp_search_orders') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const overdueOnly = Boolean(args.overdueOnly);
    const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
    const orders = await prisma.productionOrder.findMany({
      where: {
        ...(overdueOnly
          ? {
              dueDate: { lt: startOfDay(new Date()) },
              status: { notIn: ['COMPLETED', 'CANCELLED'] },
            }
          : {}),
        ...(query
          ? {
              OR: [
                { code: { contains: query, mode: 'insensitive' } },
                {
                  customer: {
                    OR: [
                      { searchName: { contains: query, mode: 'insensitive' } },
                      { firstName: { contains: query, mode: 'insensitive' } },
                      { lastName: { contains: query, mode: 'insensitive' } },
                    ],
                  },
                },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      select: {
        id: true,
        code: true,
        status: true,
        intakeStage: true,
        targetQuantity: true,
        completedQuantity: true,
        dueDate: true,
        customer: { select: { firstName: true, lastName: true } },
        product: { select: { name: true } },
      },
    });
    return { count: orders.length, orders };
  }

  if (toolName === 'erp_get_appointments') {
    const range =
      args.range === 'tomorrow' || args.range === 'week' ? args.range : 'today';
    const onlyMine = Boolean(args.onlyMine);
    const now = new Date();
    const from = startOfDay(range === 'tomorrow' ? addDays(now, 1) : now);
    const to = endOfDay(
      range === 'week'
        ? addDays(now, 7)
        : range === 'tomorrow'
          ? addDays(now, 1)
          : now,
    );
    const isPrivileged =
      actor.role === Role.ADMIN || actor.role === Role.MANAGER;

    const appointments = await prisma.appointment.findMany({
      where: {
        status: { in: ['SCHEDULED', 'CONFIRMED'] },
        startTime: { gte: from, lte: to },
        ...(onlyMine || !isPrivileged
          ? { responsibleUserId: actor.userId }
          : {}),
      },
      orderBy: { startTime: 'asc' },
      take: 20,
      select: {
        id: true,
        title: true,
        startTime: true,
        endTime: true,
        address: true,
        status: true,
        customer: { select: { firstName: true, lastName: true } },
      },
    });
    return { range, count: appointments.length, appointments };
  }

  if (toolName === 'erp_search_inventory') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { sku: { contains: query, mode: 'insensitive' } },
          { color: { contains: query, mode: 'insensitive' } },
          { material: { contains: query, mode: 'insensitive' } },
        ],
      },
      take: limit,
      select: {
        id: true,
        name: true,
        sku: true,
        unit: true,
        inventories: { select: { quantity: true } },
      },
    });
    return {
      count: products.length,
      items: products.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        quantity: p.inventories.reduce((s, r) => s + r.quantity, 0),
      })),
    };
  }

  if (toolName === 'erp_get_customer_summary') {
    const customerName =
      typeof args.customerName === 'string' ? args.customerName.trim() : '';
    const customers = await prisma.customer.findMany({
      where: {
        isActive: true,
        OR: [
          { searchName: { contains: customerName, mode: 'insensitive' } },
          { firstName: { contains: customerName, mode: 'insensitive' } },
          { lastName: { contains: customerName, mode: 'insensitive' } },
        ],
      },
      take: 5,
      select: {
        id: true,
        firstName: true,
        lastName: true,
      },
    });

    const canSeeBalance =
      actor.role === Role.ADMIN ||
      actor.role === Role.MANAGER ||
      actor.role === Role.SALES;
    const settings = canSeeBalance
      ? await prisma.shopSettings.findUnique({
          where: { id: 'singleton' },
          select: { storedUnit: true },
        })
      : null;
    const storedUnit = settings?.storedUnit === 'TOMAN' ? 'TOMAN' : 'RIAL';

    const summaries = await Promise.all(
      customers.map(async (c) => {
        const orders = await prisma.productionOrder.findMany({
          where: { customerId: c.id },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: {
            code: true,
            status: true,
            intakeStage: true,
            dueDate: true,
          },
        });
        let balanceToman: number | null = null;
        if (canSeeBalance) {
          const agg = await prisma.customerLedger.aggregate({
            where: { customerId: c.id },
            _sum: { amount: true },
          });
          balanceToman = Math.round(
            convertMoney(Number(agg._sum.amount ?? 0), storedUnit, 'TOMAN'),
          );
        }
        return {
          id: c.id,
          name: [c.firstName, c.lastName].filter(Boolean).join(' '),
          balanceToman,
          recentOrders: orders,
        };
      }),
    );
    return { count: summaries.length, customers: summaries };
  }

  if (toolName === 'erp_get_shortages_summary') {
    const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
    const items = await prisma.productShortage.findMany({
      where: { status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        productName: true,
        quantity: true,
        createdAt: true,
      },
    });
    return { count: items.length, items };
  }

  throw new Error(`ابزار عمومی ناشناخته: ${toolName}`);
}
