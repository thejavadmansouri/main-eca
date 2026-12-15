import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';

export const KARDEX_EXPORT_LIMIT = 50_000;

/** خروجی اکسل گزارش‌ها — نگهداری، موجودی، کاردکس */
@Injectable()
export class ExportService {
  constructor(private readonly prisma: PrismaService) {}

  private toXlsx(rows: Array<Record<string, unknown>>, sheetName: string): Buffer {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    const safeSheet =
      sheetName.replace(/[:\\/?*\[\]]/g, '_').trim().slice(0, 31) || 'Sheet1';
    XLSX.utils.book_append_sheet(wb, ws, safeSheet);
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** گزارش نگهداری دستگاه — همان بازهٔ گزارش وب */
  async maintenanceXlsx(fromIso?: string, toIso?: string): Promise<Buffer> {
    const to = toIso ? new Date(toIso) : new Date();
    const from = fromIso ? new Date(fromIso) : new Date(to.getTime() - 30 * 86_400_000);

    const runs = await this.prisma.machineServiceRun.findMany({
      where: { doneAt: { gte: from, lte: to } },
      orderBy: { doneAt: 'desc' },
      include: {
        machine: { select: { code: true, name: true, stationCode: true } },
      },
    });

    const rows = runs.map((r) => ({
      'کد دستگاه': r.machine.code,
      'نام دستگاه': r.machine.name,
      'ایستگاه': r.machine.stationCode ?? '',
      'سرویس': r.title,
      'تکنسین': r.technician ?? '',
      'تاریخ': r.doneAt.toISOString().slice(0, 10),
      'هزینه (ریال)': Math.round(r.cost ?? 0),
      'توضیح': r.note ?? '',
    }));

    return this.toXlsx(rows, 'گزارش نگهداری');
  }

  /** موجودی فعلی همه‌ی کالاها (جمع بین انبارها) */
  async inventoryXlsx(warehouseId?: string): Promise<Buffer> {
    const groups = await this.prisma.inventory.groupBy({
      by: ['productId'],
      where: warehouseId ? { location: { warehouseId } } : undefined,
      _sum: { quantity: true },
    });
    const stockMap = new Map(groups.map((g) => [g.productId, g._sum.quantity ?? 0]));

    const products = await this.prisma.product.findMany({
      where: { isActive: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        sku: true,
        unit: true,
        minStock: true,
        category: { select: { name: true } },
        brand: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });

    const rows = products.map((p) => ({
      'کد کالا': p.sku,
      'نام کالا': p.name,
      'دسته': p.category?.name ?? '',
      'برند': p.brand?.name ?? '',
      'واحد': p.unit,
      'موجودی': stockMap.get(p.id) ?? 0,
      'حداقل موجودی': p.minStock,
      'وضعیت':
        (stockMap.get(p.id) ?? 0) < p.minStock ? 'زیر حداقل ⚠' : 'تأمین‌شده',
    }));

    return this.toXlsx(rows, 'موجودی انبار');
  }

  /** کاردکس یک کالا — تا ۵۰٬۰۰۰ گردش اخیر به‌همراه هشدار در صورت برش */
  async kardexXlsxWithMeta(
    productId: string,
  ): Promise<{ buffer: Buffer; truncated: boolean; limit: number }> {
    if (!productId?.trim()) {
      throw new BadRequestException('شناسه کالا الزامی است.');
    }
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { name: true, sku: true },
    });

    const logs = await this.prisma.inventoryLog.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
      take: KARDEX_EXPORT_LIMIT + 1,
      include: {
        location: { select: { name: true } },
        user: { select: { fullName: true } },
      },
    });

    const truncated = logs.length > KARDEX_EXPORT_LIMIT;
    const slice = truncated ? logs.slice(0, KARDEX_EXPORT_LIMIT) : logs;

    const rows: Array<Record<string, unknown>> = slice.map((log) => ({
      'تاریخ': log.createdAt.toISOString().slice(0, 16).replace('T', ' '),
      'عملیات': log.action,
      'قفسه': log.location?.name ?? '',
      'تعداد': log.quantity,
      'کاربر': log.user?.fullName ?? '',
      'توضیح': log.note ?? '',
    }));

    if (truncated) {
      rows.unshift({
        'تاریخ': '⚠️ هشدار',
        'عملیات': 'TRUNCATED',
        'قفسه': '',
        'تعداد': KARDEX_EXPORT_LIMIT,
        'کاربر': '',
        'توضیح':
          'تعداد گردش‌های این کالا بیش از ۵۰٬۰۰۰ ردیف است؛ فقط ۵۰٬۰۰۰ گردش اخیر در این فایل درج شده است.',
      });
    }

    return {
      buffer: this.toXlsx(rows, `کاردکس ${product?.name ?? productId}`),
      truncated,
      limit: KARDEX_EXPORT_LIMIT,
    };
  }

  /** کاردکس یک کالا — همه‌ی لاگ‌های انبار */
  async kardexXlsx(productId: string): Promise<Buffer> {
    const { buffer } = await this.kardexXlsxWithMeta(productId);
    return buffer;
  }
}
