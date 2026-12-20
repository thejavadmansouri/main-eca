import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** بچ/لو کالا — ثبت دسته‌های ورودی با تاریخ انقضا و هشدار انقضای نزدیک */
@Injectable()
export class LotsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: {
    productId: string;
    lotNumber: string;
    expiryDate?: string;
    quantity?: number;
    unitPrice?: number;
    locationId?: string;
    warehouseId?: string;
    note?: string;
  }) {
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('کالا پیدا نشد.');

    return this.prisma.inventoryLot.create({
      data: {
        productId: dto.productId,
        lotNumber: dto.lotNumber.trim(),
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        quantity: dto.quantity ?? 0,
        unitPrice: dto.unitPrice,
        locationId: dto.locationId || null,
        warehouseId: dto.warehouseId || null,
        note: dto.note || null,
      },
      include: { product: { select: { id: true, name: true, unit: true } } },
    });
  }

  /** بچ‌هایی که تا N روز آینده منقضی می‌شوند (پیش‌فرض ۳۰ روز، یا با includeNoExpiry همه بچ‌ها) */
  async expiring(days = 30, includeNoExpiry = false) {
    const clampedDays = Math.min(3650, Math.max(1, Number.isFinite(days) ? days : 30));
    const limit = new Date(Date.now() + clampedDays * 86_400_000);
    return this.prisma.inventoryLot.findMany({
      where: includeNoExpiry
        ? { OR: [{ expiryDate: null }, { expiryDate: { lte: limit } }] }
        : { expiryDate: { not: null, lte: limit } },
      orderBy: [{ expiryDate: 'asc' }, { createdAt: 'desc' }],
      take: includeNoExpiry ? 200 : 50,
      include: { product: { select: { id: true, name: true, unit: true } } },
    });
  }

  /** بچ‌های یک کالا (یا آخرین بچ‌ها وقتی productId مشخص نشود) */
  async byProduct(productId?: string) {
    const trimmed = productId?.trim();
    if (!trimmed) {
      return this.prisma.inventoryLot.findMany({
        orderBy: [{ expiryDate: 'asc' }, { createdAt: 'desc' }],
        take: 200,
        include: {
          product: { select: { id: true, name: true, unit: true } },
          location: { select: { name: true } },
        },
      });
    }
    return this.prisma.inventoryLot.findMany({
      where: { productId: trimmed },
      orderBy: { expiryDate: 'asc' },
      include: { location: { select: { name: true } } },
    });
  }
}
