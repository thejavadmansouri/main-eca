import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  forceTextCellsInColumn,
  KARDEX_EXPORT_LIMIT,
  sanitizeExcelSheetName,
} from '../inventory/kardex-excel.helper';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';

export { KARDEX_EXPORT_LIMIT };

/** خروجی اکسل گزارش‌ها — نگهداری، موجودی، کاردکس */
@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly warehouseAccess?: WarehouseAccessService,
    @Optional() private readonly inventoryService?: InventoryService,
  ) {}

  private toXlsx(
    rows: Array<Record<string, unknown>>,
    sheetName: string,
    textColumns: string[] = [],
  ): Buffer {
    const ws = XLSX.utils.json_to_sheet(rows);
    for (const col of textColumns) {
      forceTextCellsInColumn(ws, col, rows.length);
    }
    const wb = XLSX.utils.book_new();
    const safeSheet = sanitizeExcelSheetName(sheetName, 'Sheet1');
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

  /** موجودی فعلی همه‌ی کالاها (جمع بین انبارهای مجاز) */
  async inventoryXlsx(
    warehouseId?: string,
    user?: WarehouseAccessActor,
  ): Promise<Buffer> {
    if (warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, warehouseId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    const invWhere = warehouseId
      ? { location: { warehouseId } }
      : allowed != null
        ? { location: { warehouseId: { in: allowed } } }
        : undefined;

    const groups = await this.prisma.inventory.groupBy({
      by: ['productId'],
      where: invWhere,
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

    const rows = products.map((p) => {
      const stock = stockMap.get(p.id) ?? 0;
      const isLow = stock < 0 || (p.minStock > 0 && stock <= p.minStock);
      return {
        'کد کالا': p.sku,
        'نام کالا': p.name,
        'دسته': p.category?.name ?? '',
        'برند': p.brand?.name ?? '',
        'واحد': p.unit,
        'موجودی': stock,
        'حداقل موجودی': p.minStock,
        'وضعیت': isLow ? 'زیر حداقل ⚠' : 'تأمین‌شده',
      };
    });

    return this.toXlsx(rows, 'موجودی انبار', ['A']);
  }

  /** کاردکس یک کالا — مسیر واحد مشترک با InventoryService.kardexExcelWithMeta */
  async kardexXlsxWithMeta(
    productId: string,
    user?: WarehouseAccessActor,
    filters: {
      startDate?: string;
      endDate?: string;
      action?: string;
      warehouseId?: string;
      locationId?: string;
    } = {},
  ): Promise<{ buffer: Buffer; truncated: boolean; limit: number; sku: string }> {
    if (!productId?.trim()) {
      throw new BadRequestException('شناسه کالا الزامی است.');
    }
    const inv =
      this.inventoryService ??
      new InventoryService(
        this.prisma,
        undefined as any,
        undefined as any,
        this.warehouseAccess,
      );
    return inv.kardexExcelWithMeta(productId, filters, user);
  }

  /** کاردکس یک کالا — همه‌ی لاگ‌های انبار */
  async kardexXlsx(
    productId: string,
    user?: WarehouseAccessActor,
  ): Promise<Buffer> {
    const { buffer } = await this.kardexXlsxWithMeta(productId, user);
    return buffer;
  }
}
