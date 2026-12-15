import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BarcodeService } from '../barcode/barcode.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';
import { inLockOrder } from '../common/lock-order';
import { randomUUID } from 'crypto';

/**
 * تصمیمِ تکلیفِ موجودی هنگام حذفِ قفسه.
 * `transfer` → به `destinationLocationId` منتقل کن؛ `writeoff` → با `reason` صفر کن.
 */
export interface RemoveLocationOptions {
  stockAction?: 'transfer' | 'writeoff';
  destinationLocationId?: string;
  reason?: string;
}

@Injectable()
export class LocationsService {
  constructor(
    private prisma: PrismaService,
    private barcodeService: BarcodeService,
    private operation: InventoryOperationService,
    @Optional() private warehouseAccess?: WarehouseAccessService,
  ) {}

  async findAll(user?: WarehouseAccessActor) {
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    return this.prisma.location.findMany({
      where: allowed != null ? { warehouseId: { in: allowed } } : undefined,
      include: {
        type: true,
        children: true,
        parent: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async create(dto: any, user?: WarehouseAccessActor) {
    const type = await this.prisma.locationType.findUnique({
      where: { id: dto.typeId },
    });

    if (!type) {
      throw new NotFoundException('نوع موقعیت پیدا نشد');
    }

    await this.warehouseAccess?.assertWarehouseAccess(user, type.warehouseId);

    if (dto.warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, dto.warehouseId);
      if (dto.warehouseId !== type.warehouseId) {
        throw new BadRequestException(
          'نوع موقعیت انتخاب‌شده متعلق به این انبار نیست',
        );
      }
    }

    let parent: {
      id: string;
      path: string;
      code: string;
      warehouseId: string | null;
    } | null = null;

    if (dto.parentId) {
      parent = await this.prisma.location.findUnique({
        where: { id: dto.parentId },
        select: { id: true, path: true, code: true, warehouseId: true },
      });

      if (!parent) {
        throw new NotFoundException('موقعیت والد پیدا نشد');
      }
      await this.warehouseAccess?.assertWarehouseAccess(user, parent.warehouseId);
    }

    const warehouseId = type.warehouseId;

    const warehouse = warehouseId
      ? await this.prisma.warehouse.findUnique({
          where: { id: warehouseId },
          select: { code: true },
        })
      : null;
    const parentCode = parent?.code ?? warehouse?.code ?? 'WH';
    const parentPath = parent?.path ?? warehouse?.code ?? '';

    const explicitCode = dto.code?.trim() || '';
    const explicitBarcode = dto.barcode?.trim() || '';
    const path = parentPath ? `${parentPath} > ${dto.name}` : dto.name;

    const maxAttempts = explicitCode ? 1 : 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          let code = explicitCode;
          if (!code) {
            const siblings = await tx.location.findMany({
              where: dto.parentId
                ? { parentId: dto.parentId }
                : { parentId: null, warehouseId },
              select: { code: true },
            });
            const prefix = `${parentCode}-`;
            let maxSuffix = 0;
            for (const s of siblings) {
              if (s.code.startsWith(prefix)) {
                const tail = s.code.slice(prefix.length);
                if (/^\d+$/.test(tail)) {
                  const n = parseInt(tail, 10);
                  if (n > maxSuffix) maxSuffix = n;
                }
              }
            }
            let n = Math.max(siblings.length, maxSuffix) + 1 + attempt;
            do {
              code = `${parentCode}-${String(n).padStart(2, '0')}`;
              n++;
            } while (await tx.location.findUnique({ where: { code } }));
          }

          const barcode = explicitBarcode || `LOC-${code}`;

          return await tx.location.create({
            data: {
              id: randomUUID(),
              name: dto.name,
              code,
              typeId: dto.typeId,
              barcode,
              warehouseId,
              parentId: dto.parentId || null,
              path,
              depth: type.depth,
            },
            include: {
              type: true,
              parent: true,
            },
          });
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          if (!explicitCode && attempt < maxAttempts - 1) {
            continue;
          }
          throw new ConflictException('کد یا بارکد موقعیت تکراری است');
        }
        throw err;
      }
    }
  }

  async findOne(id: string) {
    return this.prisma.location.findUnique({
      where: {
        id,
      },

      include: {
        type: true,
        parent: true,
        children: true,
      },
    });
  }

  async findChildren(
    parentId: string | null,
    warehouseId?: string,
    user?: WarehouseAccessActor,
  ) {
    if (warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, warehouseId);
    }
    if (parentId) {
      await this.warehouseAccess?.assertLocationAccess(user, parentId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);

    return this.prisma.location.findMany({
      where: {
        parentId,
        isActive: true,
        ...(warehouseId
          ? { warehouseId }
          : allowed != null
            ? { warehouseId: { in: allowed } }
            : {}),
      },

      include: {
        type: true,
        // فقط شمارش فرزندان تا UI درخت بداند فلش باز/بسته بگذارد؛ خودِ فرزندان
        // با expand و lazy-load جدا گرفته می‌شوند (پرفورمنس در ۱۰۰k+).
        _count: { select: { children: { where: { isActive: true } } } },
      },

      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
  }

  async resolveByBarcode(barcode: string, user?: WarehouseAccessActor) {
    const location = await this.prisma.location.findFirst({
      where: {
        barcode,
      },

      include: {
        type: true,
        parent: true,
      },
    });
    if (location) {
      await this.warehouseAccess?.assertWarehouseAccess(
        user,
        location.warehouseId,
      );
    }
    return location;
  }

  async getPath(id: string, user?: WarehouseAccessActor): Promise<string> {
    if (user) {
      await this.warehouseAccess?.assertLocationAccess(user, id);
    }
    const location = await this.findOne(id);

    if (!location) return '';

    if (!location.parent) return location.name;

    return `${await this.getPath(location.parent.id)} / ${location.name}`;
  }

  // ---------------------------------------------------------------------------
  // حذف (طبق قانون تغییرناپذیری): زیردرختِ کاملاً خالی و بی‌سابقه واقعاً حذف
  // می‌شود؛ هر زیردرختی که موجودی/لاگ/عملیات‌در‌انتظار/شمارش/... دارد فقط
  // غیرفعال (soft-delete) می‌شود تا کد چاپ‌شده و سابقه‌ی حسابرسی نشکند.
  // ---------------------------------------------------------------------------

  // فرزندان را سطح‌به‌سطح جمع می‌کند (والد قبل از فرزند) تا حذف را بتوان از
  // عمیق‌ترین سطح به بالا انجام داد و قید FK والد↔فرزند نشکند.
  private async collectSubtreeLevels(
    rootId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<string[][]> {
    const levels: string[][] = [[rootId]];
    let frontier = [rootId];
    while (frontier.length > 0) {
      const children = await db.location.findMany({
        where: { parentId: { in: frontier } },
        select: { id: true },
      });
      if (children.length === 0) break;
      const ids = children.map((c) => c.id);
      levels.push(ids);
      frontier = ids;
    }
    return levels;
  }

  // آیا این مجموعه موقعیت‌ها سابقه‌ای دارند که نباید حذف فیزیکی شوند؟
  private async subtreeHasHistory(
    ids: string[],
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<boolean> {
    const where = { locationId: { in: ids } };
    const [inv, logs, pending, counts, sessionLocs, printItems, prodReqs] =
      await Promise.all([
        db.inventory.count({ where }),
        db.inventoryLog.count({ where }),
        db.pendingOperation.count({ where }),
        db.inventoryCount.count({ where }),
        db.inventorySessionLocation.count({ where }),
        db.printJobItem.count({ where }),
        db.productCreationRequest.count({ where }),
      ]);
    return (
      inv + logs + pending + counts + sessionLocs + printItems + prodReqs > 0
    );
  }

  /**
   * موجودیِ زنده‌ی نشسته روی یک زیردرخت.
   *
   * فقط ردیف‌های مثبت مهم‌اند: همین‌هایند که اگر قفسه حذف شود «بی‌صاحب» می‌مانند
   * — روی صفحه‌ی فروش موجود نشان داده می‌شوند ولی سرِ ثبتِ فاکتور رد می‌شوند،
   * چون مکانشان دیگر معتبر نیست. برای همین قبل از حذف باید تکلیفشان روشن شود.
   */
  private async stockOnSubtree(
    ids: string[],
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const rows = await db.inventory.findMany({
      where: { locationId: { in: ids }, quantity: { gt: 0 } },
      select: { productId: true, locationId: true, quantity: true },
    });
    return {
      rows,
      units: rows.reduce((s, r) => s + r.quantity, 0),
      products: new Set(rows.map((r) => r.productId)).size,
      locations: new Set(rows.map((r) => r.locationId)).size,
    };
  }

  // خلاصه‌ی زیردرخت برای دیالوگ تأیید در UI (چند فرزند دارد، سابقه دارد یا نه،
  // و مهم‌تر: چقدر موجودیِ زنده رویش نشسته که باید قبل از حذف جابه‌جا/تصفیه شود).
  async getSubtreeStats(id: string, user?: WarehouseAccessActor) {
    const node = await this.prisma.location.findUnique({
      where: { id },
      select: { id: true, name: true, warehouseId: true },
    });
    if (!node) throw new NotFoundException('موقعیت پیدا نشد');
    await this.warehouseAccess?.assertWarehouseAccess(user, node.warehouseId);

    const levels = await this.collectSubtreeLevels(id);
    const allIds = levels.flat();
    const descendantCount = allIds.length - 1;
    const [hasHistory, stock] = await Promise.all([
      this.subtreeHasHistory(allIds),
      this.stockOnSubtree(allIds),
    ]);

    return {
      id: node.id,
      name: node.name,
      descendantCount,
      totalCount: allIds.length,
      hasHistory,
      willDeactivate: hasHistory,
      // اگر این‌ها صفر نباشند، UI باید اول انتخابِ «انتقال یا تصفیه» را بگیرد.
      stockUnits: stock.units,
      stockProducts: stock.products,
      stockLocations: stock.locations,
      hasStock: stock.units > 0,
    };
  }

  // حذف یک موقعیت به‌همراه کل زیردرختش.
  //
  // اگر موجودیِ زنده روی زیردرخت باشد، حذف بدون تصمیمِ صریح انجام نمی‌شود:
  // یا جنس به یک قفسه‌ی دیگر منتقل می‌شود (`transfer`)، یا تصفیه/صفر می‌شود
  // (`writeoff`). بدون تعیینِ تکلیف، جنس روی قفسه‌ی مرده «بی‌صاحب» می‌ماند و
  // دیگر قابل فروش نیست — دقیقاً باگی که این تغییر جلویش را می‌گیرد.
  async remove(
    id: string,
    opts?: RemoveLocationOptions,
    userId?: string,
    user?: WarehouseAccessActor,
  ) {
    const node = await this.prisma.location.findUnique({
      where: { id },
      select: { id: true, name: true, warehouseId: true },
    });
    if (!node) throw new NotFoundException('موقعیت پیدا نشد');
    await this.warehouseAccess?.assertWarehouseAccess(user, node.warehouseId);

    if (opts?.stockAction === 'transfer' && opts.destinationLocationId) {
      await this.warehouseAccess?.assertLocationAccess(
        user,
        opts.destinationLocationId,
      );
    }

    // جابه‌جایی/تصفیه و حذف، همه در یک تراکنش: قفل‌گذاری و خواندن سابقه/موجودی
    // داخل همین تراکنش انجام می‌شود تا تغییر هم‌زمان نتواند موجودی را جا بیندازد.
    const txOutcome = await this.prisma.$transaction(async (tx) => {
      const levels = await this.collectSubtreeLevels(id, tx);
      const allIds = levels.flat();
      const idSet = new Set(allIds);

      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT "id" FROM "Location" WHERE "id" = ANY(${allIds}::text[]) ORDER BY "id" ASC FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "Inventory" WHERE "locationId" = ANY(${allIds}::text[]) ORDER BY "id" ASC FOR UPDATE`;
      }

      const txNode =
        typeof tx.location.findUnique === 'function'
          ? await tx.location.findUnique({
              where: { id },
              select: { id: true, name: true, warehouseId: true },
            })
          : await tx.location.findFirst({
              where: { id },
              select: { id: true, name: true, warehouseId: true },
            });
      if (!txNode) {
        throw new NotFoundException('موقعیت پیدا نشد');
      }
      const locationName = txNode.name ?? node.name;
      const locationWarehouseId =
        txNode.warehouseId !== undefined ? txNode.warehouseId : node.warehouseId;

      const [hasHistory, stock] = await Promise.all([
        this.subtreeHasHistory(allIds, tx),
        this.stockOnSubtree(allIds, tx),
      ]);

      // موجودیِ زنده دارد ولی تکلیفش روشن نشده → به UI بگو انتخاب بگیرد.
      if (stock.units > 0 && !opts?.stockAction) {
        throw new BadRequestException({
          error: 'LOCATION_HAS_STOCK',
          stockUnits: stock.units,
          stockProducts: stock.products,
          stockLocations: stock.locations,
          message: `این موقعیت ${stock.units} عدد موجودی روی ${stock.locations} قفسه دارد؛ اول جابه‌جا یا تصفیه‌اش کن.`,
        });
      }

      if (stock.units > 0 && opts?.stockAction === 'transfer') {
        const dest = opts.destinationLocationId;
        if (!dest) {
          throw new BadRequestException({
            error: 'DESTINATION_REQUIRED',
            message: 'برای انتقال، قفسه‌ی مقصد را انتخاب کن.',
          });
        }
        if (idSet.has(dest)) {
          throw new BadRequestException({
            error: 'DESTINATION_INSIDE_SUBTREE',
            message: 'مقصد نمی‌تواند خودِ همین شاخه‌ای باشد که حذف می‌شود.',
          });
        }
        const destLoc = await tx.location.findFirst({
          where: { id: dest, isActive: true, warehouseId: locationWarehouseId },
          select: { id: true },
        });
        if (!destLoc) {
          throw new BadRequestException({
            error: 'DESTINATION_NOT_FOUND',
            message: 'قفسه‌ی مقصد پیدا نشد یا در این انبار فعال نیست.',
          });
        }
      }
      if (
        stock.units > 0 &&
        opts?.stockAction === 'writeoff' &&
        !opts.reason?.trim()
      ) {
        throw new BadRequestException({
          error: 'REASON_REQUIRED',
          message: 'برای تصفیه‌ی موجودی، نوشتن دلیل الزامی است.',
        });
      }

      // ۱) خالی کردنِ موجودی طبق تصمیم — از تک‌نقطه‌ی تغییر موجودی (قانون ۱).
      if (stock.units > 0) {
        for (const r of inLockOrder(stock.rows)) {
          if (opts!.stockAction === 'transfer') {
            await this.operation.execute(
              {
                type: 'TRANSFER',
                productId: r.productId,
                locationId: r.locationId,
                toLocationId: opts!.destinationLocationId,
                quantity: r.quantity,
                source: 'LOCATION_DELETE',
                userId: userId ?? null,
                note: `انتقال به‌خاطر حذف «${locationName}»`,
              },
              tx,
            );
          } else {
            await this.operation.execute(
              {
                type: 'ADJUST',
                productId: r.productId,
                locationId: r.locationId,
                targetQuantity: 0,
                source: 'LOCATION_DELETE',
                userId: userId ?? null,
                note: opts!.reason!.trim(),
              },
              tx,
            );
          }
        }
      }

      // ۲) حذف/غیرفعال‌سازی.
      if (hasHistory || stock.units > 0) {
        await tx.location.updateMany({
          where: { id: { in: allIds } },
          data: { isActive: false, deletedAt: new Date() },
        });
      } else {
        for (let i = levels.length - 1; i >= 0; i--) {
          await tx.location.deleteMany({ where: { id: { in: levels[i] } } });
        }
      }

      return {
        deactivated: hasHistory || stock.units > 0,
        movedUnits: stock.units,
        affected: allIds.length,
        locationName,
      };
    });

    const { deactivated, movedUnits, affected, locationName } = txOutcome;
    const movedNote =
      movedUnits > 0
        ? opts!.stockAction === 'transfer'
          ? ` ${movedUnits} عدد موجودی منتقل شد.`
          : ` ${movedUnits} عدد موجودی تصفیه شد.`
        : '';

    return {
      mode: deactivated ? ('deactivated' as const) : ('deleted' as const),
      affected,
      movedUnits,
      stockAction: opts?.stockAction ?? null,
      message: deactivated
        ? `«${locationName}» و ${affected - 1} زیرمجموعه غیرفعال شدند.${movedNote}`
        : `«${locationName}» و ${affected - 1} زیرمجموعه حذف شدند.`,
    };
  }

  // حذف گروهی: هر موقعیت با زیردرختش طبق همان قانون بالا پردازش می‌شود.
  // موقعیت‌هایی که خودشان زیرمجموعه‌ی یک انتخاب دیگرند نادیده گرفته می‌شوند
  // (والدشان قبلاً آن‌ها را پوشش می‌دهد).
  async bulkRemove(
    ids: string[],
    opts?: RemoveLocationOptions,
    userId?: string,
    user?: WarehouseAccessActor,
  ) {
    const unique = [...new Set(ids)];
    let deleted = 0;
    let deactivated = 0;
    const done = new Set<string>();

    for (const id of unique) {
      if (done.has(id)) continue;
      const exists = await this.prisma.location.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) continue;
      const res = await this.remove(id, opts, userId, user);
      if (res.mode === 'deleted') deleted += res.affected;
      else deactivated += res.affected;
      const levels = await this.collectSubtreeLevels(id).catch(() => []);
      for (const lvl of levels) for (const x of lvl) done.add(x);
      done.add(id);
    }

    return {
      deletedCount: deleted,
      deactivatedCount: deactivated,
      message: `${deleted} موقعیت حذف و ${deactivated} موقعیت غیرفعال شد.`,
    };
  }
}
