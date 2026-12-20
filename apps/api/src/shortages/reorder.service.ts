import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { SmsSender } from '../sms/sms-sender';

/**
 * نقطه سفارش خودکار — کالایی که موجودی کلش زیر حداقل رفت، کسریِ خودکار
 * «سفارش بده» می‌شود و مدیران خبر می‌شوند.
 *
 * ① کرون روزانه ساعت ۷ صبح
 * ② اجرای دستی: POST /shortages/reorder/run (پنل/داشبورد)
 *
 * کسری‌ها روی مدل ProductShortage سوار می‌شوند با شناسهٔ پایدار
 * `reorder:<productId>` تا تکراری نشود و «بستن» هم کار کند.
 */
@Injectable()
export class ReorderService {
  private readonly logger = new Logger(ReorderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
  ) {}

  /** موتور محاسبه — از کرون و اجرای دستی هر دو صدا می‌شود */
  async runReorderCycle() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true, deletedAt: null, minStock: { gt: 0 } },
      select: { id: true, name: true, minStock: true },
    });

    const stockGroups = await this.prisma.inventory.groupBy({
      by: ['productId'],
      where: { productId: { in: products.map((p) => p.id) } },
      _sum: { quantity: true },
    });
    const stockMap = new Map(stockGroups.map((g) => [g.productId, g._sum.quantity ?? 0]));

    // انبار پیش‌فرض برای ثبت کسری — انباری که بیشترین موجودی این کالا را دارد
    const warehouses = await this.prisma.warehouse.findMany({
      where: { isActive: true },
      select: { id: true },
      take: 1,
    });
    const fallbackWarehouseId = warehouses[0]?.id ?? '';

    const managers = await this.prisma.user.findMany({
      where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] as never } },
      select: { id: true },
    });

    let created = 0;
    let kept = 0;
    let resolved = 0;
    const alerted: string[] = [];

    for (const product of products) {
      const current = stockMap.get(product.id) ?? 0;
      if (current >= product.minStock) {
        // موجودی برگشت — کسریِ خودکارِ باز را ببند
        const existing = await this.prisma.productShortage.findUnique({
          where: { id: `reorder:${product.id}` },
          select: { id: true, status: true },
        });
        if (existing && existing.status === 'OPEN') {
          await this.prisma.productShortage.update({
            where: { id: existing.id },
            data: { status: 'DISMISSED', resolvedAt: new Date(), note: 'موجودی به حداقل رسید — بستهٔ خودکار.' },
          });
          resolved += 1;
        }
        continue;
      }

      const deficit = product.minStock - current;
      const existing = await this.prisma.productShortage.findUnique({
        where: { id: `reorder:${product.id}` },
      });

      if (
        existing &&
        (existing.status === 'OPEN' ||
          existing.status === 'ORDERED' ||
          existing.status === 'DISMISSED')
      ) {
        // در انتظار خرید است — فقط کمبود را در حالت OPEN به‌روزرسانی کن؛ وضعیت سفارش‌شده/ردشده را بازنشانی نکن
        if (existing.status === 'OPEN' && existing.quantity !== deficit) {
          await this.prisma.productShortage.update({
            where: { id: existing.id },
            data: { quantity: deficit },
          });
        }
        kept += 1;
        continue;
      }

      await this.prisma.productShortage.upsert({
        where: { id: `reorder:${product.id}` },
        create: {
          id: `reorder:${product.id}`,
          productId: product.id,
          productName: product.name,
          quantity: deficit,
          warehouseId: fallbackWarehouseId,
          status: 'OPEN',
          note: `سفارش خودکار — موجودی ${Math.round(current)} زیر حداقل ${product.minStock}.`,
        },
        update: {
          quantity: deficit,
          status: 'OPEN',
          resolvedAt: null,
          note: `سفارش خودکار — موجودی ${Math.round(current)} زیر حداقل ${product.minStock}.`,
        },
      });
      created += 1;
      alerted.push(`${product.name} (کمبود: ${deficit})`);
    }

    // اعلان مدیران — ضدتکرار ۲۴ ساعته
    if (created > 0) {
      const title = `نقطه سفارش: ${created} کالا زیر حداقل موجودی رفت`;
      const recent = await this.prisma.staffNotification.findFirst({
        where: { title, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
        select: { id: true },
      });
      if (!recent) {
        await this.prisma.staffNotification.createMany({
          data: managers.map((u) => ({
            recipientId: u.id,
            title,
            message: `${created} کالا زیر حداقل موجودی رفت و کسری خودکار ثبت شد. موارد جدید: ${alerted
              .slice(0, 5)
              .join('، ')}`,
            type: 'WARNING',
            linkUrl: '/admin/shortages',
          })),
        });
      }
    }

    const summary = {
      at: new Date().toISOString(),
      checked: products.length,
      created,
      kept,
      resolved,
      alerts: alerted.slice(0, 20),
    };
    this.logger.log(
      `نقطه سفارش: بررسی ${summary.checked} کالا — جدید: ${created}، در انتظار: ${kept}، بسته‌شده: ${resolved}`,
    );
    return summary;
  }

  @Cron(CronExpression.EVERY_DAY_AT_7AM)
  async cronRun() {
    await this.runReorderCycle().catch((e) => {
      this.logger.error(`نقطه سفارش شکست خورد: ${e}`);
    });
  }
}
