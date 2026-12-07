import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { ReservationService } from '../inventory/reservation.service';
import { CreateInventoryCountDto } from './dto/create-inventory-count.dto';
import { AddItemDto } from './dto/add-item.dto';

@Injectable()
export class InventoryCountService {
  constructor(
    private prisma: PrismaService,
    private operation: InventoryOperationService,
    private reservations: ReservationService,
  ) {}

  async findAll() {
    return this.prisma.inventoryCount.findMany({
      orderBy: { createdAt: 'desc' },
      include: { location: true, items: true },
    });
  }

  /**
   * انبارگردانی چرخشی — به‌جای شمارش کامل انبار، N قفسه برای شمارشِ امروز
   * انتخاب می‌کند: اول قفسه‌هایی که دیرتر شمرده شده‌اند، بعد تصادفی.
   * یک نشست با N کارتِ شمارشِ OPEN می‌سازد و همین‌جا آمادهٔ شمارش است.
   */
  async startCycle(dto: { warehouseId?: string; count?: number; excludeDays?: number }) {
    const count = Math.min(50, Math.max(1, dto.count ?? 10));
    const excludeDays = Math.max(1, dto.excludeDays ?? 14);
    const excludeBefore = new Date(Date.now() - excludeDays * 86_400_000);

    // برگ‌ها (قفسه‌هایی که زیرمجموعه ندارند) در محدودهٔ انبار
    const leafs = await this.prisma.location.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        warehouseId: dto.warehouseId || undefined,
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

  async create(dto: CreateInventoryCountDto) {
    return this.prisma.inventoryCount.create({
      data: {
        sessionId: dto.sessionId,
        locationId: dto.locationId,
        userId: dto.userId,
      },
    });
  }

  async addItem(countId: string, dto: AddItemDto) {
    return this.prisma.inventoryItem.create({
      data: {
        countId,
        productId: dto.productId,
        name: dto.name,
        goodQuantity: dto.goodQuantity ?? 0,
        badQuantity: dto.badQuantity ?? 0,
        voiceText: dto.voiceText,
        note: dto.note,
      },
    });
  }

  async findOne(id: string) {
    const count = await this.prisma.inventoryCount.findUnique({
      where: { id },
      include: {
        items: true,
        location: true,
      },
    });
    if (!count) return null;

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

  async finish(id: string) {
    return this.prisma.inventoryCount.update({
      where: { id },
      data: { status: 'FINISHED', finishedAt: new Date() },
    });
  }

  async apply(id: string) {
    const count = await this.prisma.inventoryCount.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!count) throw new NotFoundException('Inventory count not found');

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
      } else
        grouped.set(item.productId, {
          name: item.name,
          goodQuantity: item.goodQuantity,
          itemIds: [item.id],
        });
    }

    const results: any[] = unlinked.map((u) => ({
      item: u.name,
      status: 'NO_PRODUCT_LINK',
    }));

    const productIds = Array.from(grouped.keys());
    const reservationsMap = await this.reservations.forProducts(productIds);

    for (const [productId, data] of grouped.entries()) {
      const reserved = reservationsMap.get(productId) ?? 0;
      const isConflict = data.goodQuantity < reserved;
      const r = await this.operation.execute({
        type: 'ADJUST',
        productId,
        locationId: count.locationId,
        targetQuantity: data.goodQuantity,
        source: 'MOBILE',
        note: isConflict
          ? `تعدیل انبارگردانی با تعارض رزرو: فیزیکی ${data.goodQuantity}، رزرو فعال ${reserved} (کسری: ${reserved - data.goodQuantity})`
          : `Inventory count adjustment (${data.itemIds.length} item(s) merged)`,
      });
      results.push({
        product: data.name,
        oldQty: r.oldQty,
        newQty: r.newQty,
        diff: r.diff,
        reservedQty: reserved,
        hasReservationConflict: isConflict,
        reservationShortage: isConflict ? reserved - data.goodQuantity : 0,
      });
    }

    await this.prisma.inventoryCount.update({
      where: { id },
      data: { status: 'APPLIED' },
    });
    return results;
  }
}
