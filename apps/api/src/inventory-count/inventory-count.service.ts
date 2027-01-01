import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { ReservationService } from '../inventory/reservation.service';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';
import { EventsGateway } from '../realtime/events.gateway';
import { inLockOrder } from '../common/lock-order';
import { CreateInventoryCountDto } from './dto/create-inventory-count.dto';
import { AddItemDto } from './dto/add-item.dto';

@Injectable()
export class InventoryCountService {
  constructor(
    private prisma: PrismaService,
    private operation: InventoryOperationService,
    private reservations: ReservationService,
    @Optional() private warehouseAccess?: WarehouseAccessService,
    @Optional() private realtime?: EventsGateway,
  ) {}

  async findAll(user?: WarehouseAccessActor) {
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    return this.prisma.inventoryCount.findMany({
      where:
        allowed != null
          ? { location: { warehouseId: { in: allowed } } }
          : undefined,
      orderBy: { createdAt: 'desc' },
      include: { location: true, items: true },
    });
  }

  /**
   * انبارگردانی چرخشی — به‌جای شمارش کامل انبار، N قفسه برای شمارشِ امروز
   * انتخاب می‌کند: اول قفسه‌هایی که دیرتر شمرده شده‌اند، بعد تصادفی.
   * یک نشست با N کارتِ شمارشِ OPEN می‌سازد و همین‌جا آمادهٔ شمارش است.
   */
  async startCycle(
    dto: { warehouseId?: string; count?: number; excludeDays?: number },
    user?: WarehouseAccessActor,
  ) {
    if (dto.warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, dto.warehouseId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);

    const count = Math.min(50, Math.max(1, dto.count ?? 10));
    const excludeDays = Math.max(1, dto.excludeDays ?? 14);
    const excludeBefore = new Date(Date.now() - excludeDays * 86_400_000);

    // برگ‌ها (قفسه‌هایی که زیرمجموعه ندارند) در محدودهٔ انبار
    const leafs = await this.prisma.location.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        warehouseId: dto.warehouseId
          ? dto.warehouseId
          : allowed != null
            ? { in: allowed }
            : undefined,
        children: { none: {} },
      },
      select: {
        id: true,
        code: true,
        name: true,
        barcode: true,
        inventories: { select: { quantity: true } },
      },
      take: 2000,
    });

    if (leafs.length === 0) {
      throw new NotFoundException('قفسه‌ای برای شمارش چرخشی پیدا نشد.');
    }

    // آخرین شمارش هر قفسه
    const lastCounts = await this.prisma.inventoryCount.groupBy({
      by: ['locationId'],
      where: { locationId: { in: leafs.map((l) => l.id) } },
      _max: { createdAt: true },
    });
    const lastCountMap = new Map(
      lastCounts.map((g) => [g.locationId, g._max.createdAt?.getTime() ?? 0]),
    );

    // ① قفسه‌هایی که در excludeDays گذشته شمرده نشده‌اند (اولویت)، مرتب بر قدیمی‌ترین شمارش
    // ② اگر کم بود، قفسه‌های با موجودی که اصلاً شمرده نشده‌اند
    const candidates = leafs
      .map((l) => ({
        ...l,
        lastCounted: lastCountMap.get(l.id) ?? 0,
        stock: l.inventories.reduce((s, i) => s + i.quantity, 0),
      }))
      .sort((a, b) => {
        const aFresh = a.lastCounted >= excludeBefore.getTime();
        const bFresh = b.lastCounted >= excludeBefore.getTime();
        if (aFresh !== bFresh) return aFresh ? 1 : -1; // تازه‌شمرده‌ها به ته
        if (a.lastCounted !== b.lastCounted) return a.lastCounted - b.lastCounted; // قدیمی‌ترین شمارش اول
        return b.stock - a.stock; // بعد قفسه‌های پرتر
      });

    const picked = candidates.slice(0, count);

    const session = await this.prisma.inventorySession.create({
      data: {
        warehouseId: dto.warehouseId || null,
        status: 'OPEN',
        counts: {
          create: picked.map((loc) => ({
            locationId: loc.id,
            status: 'OPEN',
          })),
        },
      },
      include: { counts: { include: { location: { select: { id: true, code: true, name: true, barcode: true } } } } },
    });

    return {
      sessionId: session.id,
      pickedCount: picked.length,
      candidatePool: candidates.length,
      locations: picked.map((l) => ({
        id: l.id,
        code: l.code,
        name: l.name,
        barcode: l.barcode,
        lastCountedAt: l.lastCounted ? new Date(l.lastCounted).toISOString() : null,
      })),
    };
  }

  async create(dto: CreateInventoryCountDto, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    return this.prisma.inventoryCount.create({
      data: {
        sessionId: dto.sessionId,
        locationId: dto.locationId,
        userId: dto.userId,
      },
    });
  }

  private async resolveDefaultCategoryId(): Promise<string | undefined> {
    if (!this.prisma.category?.findFirst) return undefined;
    const existing = await this.prisma.category.findFirst({
      where: { OR: [{ name: 'عمومی' }, { code: 'GENERAL' }] },
      select: { id: true },
    });
    if (existing) return existing.id;
    if (!this.prisma.category?.create) return undefined;
    try {
      const created = await this.prisma.category.create({
        data: { name: 'عمومی', code: 'GENERAL' },
        select: { id: true },
      });
      return created.id;
    } catch {
      const retry = await this.prisma.category.findFirst({
        where: { OR: [{ name: 'عمومی' }, { code: 'GENERAL' }] },
        select: { id: true },
      });
      return retry?.id;
    }
  }

  async addItem(countId: string, dto: AddItemDto, user?: WarehouseAccessActor) {
    // احراز دسترسی انبار و دسته‌بندی پیش‌فرض پیش از قفل تراکنش (جلوگیری از کوئری بیرونی حین FOR UPDATE)
    if (this.warehouseAccess && this.prisma.inventoryCount?.findUnique) {
      const meta = await this.prisma.inventoryCount.findUnique({
        where: { id: countId },
        select: { location: { select: { warehouseId: true } } },
      });
      if (meta) {
        await this.warehouseAccess.assertWarehouseAccess(
          user,
          meta.location?.warehouseId,
        );
      }
    }
    const defaultCategoryId = !dto.categoryId?.trim()
      ? await this.resolveDefaultCategoryId()
      : undefined;

    const run = async (tx: any) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${countId} FOR UPDATE`;
      }
      const count = await tx.inventoryCount.findUnique({
        where: { id: countId },
        select: {
          id: true,
          status: true,
          location: { select: { warehouseId: true } },
        },
      });
      if (!count) throw new NotFoundException('Inventory count not found');

      if (count.status !== 'OPEN') {
        throw new BadRequestException(
          count.status === 'APPLIED'
            ? 'افزودن کالا به شمارش اعمال‌شده مجاز نیست.'
            : 'افزودن کالا فقط برای شمارش‌های باز (OPEN) مجاز است.',
        );
      }

      let categoryId = dto.categoryId?.trim() || undefined;
      if (!categoryId && dto.productId && tx.product?.findUnique) {
        const product = await tx.product.findUnique({
          where: { id: dto.productId },
          select: { categoryId: true },
        });
        categoryId = product?.categoryId ?? undefined;
      }
      if (!categoryId) {
        categoryId = defaultCategoryId;
      }

      return tx.inventoryItem.create({
        data: {
          countId,
          productId: dto.productId,
          name: dto.name,
          ...(categoryId ? { categoryId } : {}),
          ...(dto.brandId?.trim() ? { brandId: dto.brandId.trim() } : {}),
          ...(dto.vehicleModelId?.trim()
            ? { vehicleModelId: dto.vehicleModelId.trim() }
            : {}),
          goodQuantity: dto.goodQuantity ?? 0,
          badQuantity: dto.badQuantity ?? 0,
          voiceText: dto.voiceText,
          note: dto.note,
        },
      });
    };

    if (typeof (this.prisma as any).$transaction === 'function') {
      return this.prisma.$transaction(run);
    }
    return run(this.prisma);
  }

  async findOne(id: string, user?: WarehouseAccessActor) {
    const count = await this.prisma.inventoryCount.findUnique({
      where: { id },
      include: {
        items: true,
        location: true,
      },
    });
    if (!count) throw new NotFoundException('Inventory count not found');
    await this.warehouseAccess?.assertWarehouseAccess(
      user,
      count.location?.warehouseId,
    );

    const productIds = count.items
      .map((i) => i.productId)
      .filter((pid): pid is string => Boolean(pid));

    const reservationsMap = await this.reservations.forProducts(productIds);

    let hasReservationConflict = false;
    let totalReservationShortage = 0;

    const itemsWithConflicts = count.items.map((item) => {
      const reservedQuantity = item.productId
        ? reservationsMap.get(item.productId) ?? 0
        : 0;
      const isConflict = item.productId
        ? item.goodQuantity < reservedQuantity
        : false;
      const shortage = isConflict ? reservedQuantity - item.goodQuantity : 0;
      if (isConflict) {
        hasReservationConflict = true;
        totalReservationShortage += shortage;
      }
      return {
        ...item,
        reservedQuantity,
        hasReservationConflict: isConflict,
        reservationShortage: shortage,
      };
    });

    return {
      ...count,
      items: itemsWithConflicts,
      hasReservationConflict,
      totalReservationShortage,
    };
  }

  async finish(id: string, user?: WarehouseAccessActor) {
    if (this.warehouseAccess && this.prisma.inventoryCount?.findUnique) {
      const meta = await this.prisma.inventoryCount.findUnique({
        where: { id },
        select: { location: { select: { warehouseId: true } } },
      });
      if (meta) {
        await this.warehouseAccess.assertWarehouseAccess(
          user,
          meta.location?.warehouseId,
        );
      }
    }

    const run = async (tx: any) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${id} FOR UPDATE`;
      }
      const existing = await tx.inventoryCount.findUnique({
        where: { id },
        select: {
          locationId: true,
          items: { select: { productId: true } },
          id: true,
          status: true,
          location: { select: { warehouseId: true } },
        },
      });
      if (!existing) throw new NotFoundException('Inventory count not found');

      if (existing.status === 'APPLIED') {
        throw new ConflictException(
          'شمارش اعمال‌شده قابل بازگشت به وضعیت پایان‌یافته نیست.',
        );
      }
      if (existing.status !== 'OPEN') {
        throw new BadRequestException('این شمارش قبلاً پایان یافته است.');
      }
      if (typeof tx.inventoryItem?.count === 'function') {
        const linkedCount = await tx.inventoryItem.count({
          where: { countId: id, productId: { not: null } },
        });
        if (linkedCount === 0) {
          throw new BadRequestException(
            'شمارش بدون قلم متصل به کالا قابل پایان دادن نیست.',
          );
        }
      }

      // Freeze the book balance for every linked SKU, including empty shelves.
      const ids = existing.items.flatMap((row: {productId: string | null}) => row.productId ? [row.productId] : []);
      const stock = await tx.inventory.findMany({
        where: { locationId: existing.locationId, productId: { in: ids } },
        select: { productId: true, quantity: true },
      });
      const stockAtFinish: Record<string, number> = Object.fromEntries(ids.map((id: string) => [id, 0]));
      for (const row of stock) stockAtFinish[row.productId] = row.quantity;
      if (typeof tx.inventoryCount.updateMany === 'function') {
        const claimed = await tx.inventoryCount.updateMany({
          where: { id, status: 'OPEN' },
          data: { status: 'FINISHED', finishedAt: new Date(), stockAtFinish },
        });
        if (claimed.count === 0) {
          throw new ConflictException('وضعیت شمارش هم‌زمان تغییر کرده است.');
        }
        return tx.inventoryCount.findUnique({ where: { id } });
      }

      return tx.inventoryCount.update({
        where: { id },
        data: { status: 'FINISHED', finishedAt: new Date(), stockAtFinish },
      });
    };

    if (typeof (this.prisma as any).$transaction === 'function') {
      return this.prisma.$transaction(run);
    }
    return run(this.prisma);
  }

  async apply(id: string, user?: WarehouseAccessActor) {
    // پیش‌خوانی دسترسی انبار و رزروها پیش از باز شدن تراکنش FOR UPDATE
    let preReservationsMap: Map<string, number> | null = null;
    if (this.prisma.inventoryCount?.findUnique) {
      const preMeta = await this.prisma.inventoryCount.findUnique({
        where: { id },
        select: {
          location: { select: { warehouseId: true } },
          items: { select: { productId: true } },
        },
      });
      if (preMeta) {
        await this.warehouseAccess?.assertWarehouseAccess(
          user,
          preMeta.location?.warehouseId,
        );
        const preProductIds = Array.from(
          new Set(
            (preMeta.items ?? [])
              .map((it: any) => it.productId)
              .filter((pid: any): pid is string => Boolean(pid)),
          ),
        );
        if (preProductIds.length > 0) {
          preReservationsMap = await this.reservations.forProducts(preProductIds);
        }
      }
    }

    const results = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${id} FOR UPDATE`;
      }
      const count = await tx.inventoryCount.findUnique({
        where: { id },
        include: { items: true, location: { select: { warehouseId: true } } },
      });
      if (!count) throw new NotFoundException('Inventory count not found');

      if (count.status === 'APPLIED') {
        throw new ConflictException({
          error: 'ALREADY_APPLIED',
          message: 'این شمارش قبلاً اعمال شده است',
        });
      }
      if (count.status !== 'FINISHED') {
        throw new BadRequestException({
          error: 'NOT_FINISHED',
          message: 'پیش از اعمال شمارش روی موجودی، ابتدا باید شمارش را پایان دهید',
        });
      }

      const claimed = await tx.inventoryCount.updateMany({
        where: { id, status: 'FINISHED' },
        data: { status: 'APPLIED' },
      });
      if (claimed.count === 0) {
        throw new ConflictException({
          error: 'ALREADY_APPLIED',
          message: 'این شمارش قبلاً اعمال شده است',
        });
      }

      const grouped = new Map<
        string,
        { name: string; goodQuantity: number; itemIds: string[] }
      >();
      const unlinked: { name: string }[] = [];

      for (const item of count.items) {
        if (!item.productId) {
          unlinked.push({ name: item.name });
          continue;
        }
        const existing = grouped.get(item.productId);
        if (existing) {
          existing.goodQuantity += item.goodQuantity;
          existing.itemIds.push(item.id);
        } else {
          grouped.set(item.productId, {
            name: item.name,
            goodQuantity: item.goodQuantity,
            itemIds: [item.id],
          });
        }
      }

      if (grouped.size === 0) {
        throw new BadRequestException(
          'هیچ قلم متصل به کالایی در این شمارش وجود ندارد؛ اعمال شمارش روی موجودی امکان‌پذیر نیست.',
        );
      }

      const out: any[] = unlinked.map((u) => ({
        item: u.name,
        status: 'NO_PRODUCT_LINK',
      }));

      const orderedEntries = inLockOrder(
        Array.from(grouped.entries()),
        ([productId]) => ({ productId, locationId: count.locationId }),
      );
      const productIds = orderedEntries.map(([productId]) => productId);
      const reservationsMap =
        preReservationsMap ?? (await this.reservations.forProducts(productIds));

      for (const [productId, data] of orderedEntries) {
        const reserved = reservationsMap.get(productId) ?? 0;
        const isConflict = data.goodQuantity < reserved;
        const r = await this.operation.execute(
          {
            type: 'ADJUST',
            productId,
            locationId: count.locationId,
            targetQuantity: data.goodQuantity,
            source: 'MOBILE',
            note: isConflict
              ? `تعدیل انبارگردانی با تعارض رزرو: فیزیکی ${data.goodQuantity}، رزرو فعال ${reserved} (کسری: ${reserved - data.goodQuantity})`
              : `Inventory count adjustment (${data.itemIds.length} item(s) merged)`,
          },
          tx,
        );
        // ADJUST reads oldQty under FOR UPDATE. Throw inside the same transaction
        // to undo the claim and all adjustments, even for a multi-product count.
        const snapshot = count.stockAtFinish as Record<string, number> | null;
        if (!snapshot || !Object.hasOwn(snapshot, productId) || snapshot[productId] !== r.oldQty) {
          throw new ConflictException({
            error: 'COUNT_STALE', productId,
            message: 'موجودی پس از شمارش تغییر کرده یا ماندهٔ مبنا موجود نیست. قفسه را دوباره شمارش کنید.',
          });
        }
        out.push({
          product: data.name,
          oldQty: r.oldQty,
          newQty: r.newQty,
          diff: r.diff,
          reservedQty: reserved,
          hasReservationConflict: isConflict,
          reservationShortage: isConflict ? reserved - data.goodQuantity : 0,
        });
      }

      return out;
    });

    this.realtime?.broadcast({ type: 'stock.changed' });
    return results;
  }
}
