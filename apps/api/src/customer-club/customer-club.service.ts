import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  UpdateLoyaltyTierDto,
  UpdateClubSettingsDto,
  AdjustCustomerPointsDto,
} from './dto/customer-club.dto';

@Injectable()
export class CustomerClubService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────────────────── سطوح وفاداری (Tiers) ─────────────────────────
  async getTiers() {
    return this.prisma.customerLoyaltyTier.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: {
          select: { customers: true },
        },
      },
    });
  }

  async createTier(dto: UpdateLoyaltyTierDto) {
    return this.prisma.customerLoyaltyTier.create({
      data: dto,
    });
  }

  async updateTier(id: string, dto: UpdateLoyaltyTierDto) {
    const tier = await this.prisma.customerLoyaltyTier.findUnique({ where: { id } });
    if (!tier) throw new NotFoundException('سطح وفاداری مورد نظر یافت نشد.');

    return this.prisma.customerLoyaltyTier.update({
      where: { id },
      data: dto,
    });
  }

  async deleteTier(id: string) {
    const tier = await this.prisma.customerLoyaltyTier.findUnique({
      where: { id },
      include: { _count: { select: { customers: true } } },
    });
    if (!tier) throw new NotFoundException('سطح مورد نظر یافت نشد.');
    if (tier._count.customers > 0) {
      throw new BadRequestException('امکان حذف سطحی که مشتریان به آن منتسب هستند وجود ندارد. می‌توانید آن را غیرفعال کنید.');
    }
    return this.prisma.customerLoyaltyTier.delete({ where: { id } });
  }

  // ───────────────────────── تنظیمات کلان باشگاه ─────────────────────────
  async getSettings() {
    let settings = await this.prisma.customerClubSettings.findUnique({
      where: { id: 'singleton' },
    });
    if (!settings) {
      settings = await this.prisma.customerClubSettings.create({
        data: {
          id: 'singleton',
          scoringBasis: 'COMBINED',
          pointsPerRial: 0.0001,
          pointsPerSheet: 5,
          pointToRialRate: 1000,
          maxDiscountPercent: 30,
          onTimePaymentBonus: 25,
          referralPoints: 50,
          isClubActive: true,
        },
      });
    }
    return settings;
  }

  async updateSettings(dto: UpdateClubSettingsDto) {
    return this.prisma.customerClubSettings.upsert({
      where: { id: 'singleton' },
      update: dto,
      create: {
        id: 'singleton',
        ...dto,
      },
    });
  }

  // ───────────────────────── اطلاعات باشگاه و کیف پول مشتری ─────────────────────────
  async getCustomerClubProfile(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        loyaltyTier: true,
        walletTransactions: {
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
    });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    const settings = await this.getSettings();
    const walletBalanceRials = customer.loyaltyPoints * settings.pointToRialRate;

    // پیدا کردن سطح بعدی
    const allTiers = await this.prisma.customerLoyaltyTier.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const currentOrder = customer.loyaltyTier?.sortOrder || 0;
    const nextTier = allTiers.find((t) => t.sortOrder > currentOrder) || null;

    return {
      customerId: customer.id,
      customerName: `${customer.firstName} ${customer.lastName || ''}`.trim(),
      loyaltyTier: customer.loyaltyTier,
      loyaltyPoints: customer.loyaltyPoints,
      walletBalanceRials,
      totalAreaPurchased: customer.totalAreaPurchased,
      totalPvcPurchased: customer.totalPvcPurchased,
      nextTier,
      transactions: customer.walletTransactions,
      settings,
    };
  }

  async adjustCustomerPoints(customerId: string, dto: AdjustCustomerPointsDto) {
    if (dto.points === 0) {
      throw new BadRequestException('مقدار تغییر امتیاز نمی‌تواند صفر باشد.');
    }

    const settings = await this.getSettings();
    const amountRials = dto.points * settings.pointToRialRate;

    const { newPoints, tx } = await this.prisma.$transaction(async (txClient) => {
      if (typeof (txClient as any).$queryRaw === 'function') {
        await (txClient as any).$queryRaw`
          SELECT "id" FROM "Customer" WHERE "id" = ${customerId} FOR UPDATE
        `;
      }

      const customer = await txClient.customer.findUnique({
        where: { id: customerId },
        select: { id: true, loyaltyPoints: true },
      });
      if (!customer) throw new NotFoundException('مشتری یافت نشد.');

      if (dto.points < 0) {
        const deduct = Math.abs(dto.points);
        if (customer.loyaltyPoints < deduct) {
          throw new BadRequestException('موجودی امتیاز کافی نیست');
        }
        const guarded = await txClient.customer.updateMany({
          where: { id: customerId, loyaltyPoints: { gte: deduct } },
          data: { loyaltyPoints: { decrement: deduct } },
        });
        if (guarded.count === 0) {
          throw new BadRequestException('موجودی امتیاز کافی نیست');
        }
      } else {
        await txClient.customer.update({
          where: { id: customerId },
          data: { loyaltyPoints: { increment: dto.points } },
        });
      }

      const fresh = await txClient.customer.findUnique({
        where: { id: customerId },
        select: { loyaltyPoints: true },
      });

      const walletTx = await txClient.customerWalletTransaction.create({
        data: {
          customerId,
          type: dto.points >= 0 ? 'PROMOTION' : 'MANUAL_ADJUST',
          points: dto.points,
          amountRials,
          notes: dto.notes,
        },
      });

      return {
        newPoints: fresh?.loyaltyPoints ?? customer.loyaltyPoints + dto.points,
        tx: walletTx,
      };
    });

    // بررسی ارتقای خودکار سطح
    await this.evaluateCustomerTier(customerId);
    const updatedCustomer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { loyaltyTier: true },
    });
    const finalPoints = updatedCustomer?.loyaltyPoints ?? newPoints;

    return {
      success: true,
      newPoints: finalPoints,
      walletBalanceRials: finalPoints * settings.pointToRialRate,
      tier: updatedCustomer?.loyaltyTier ?? null,
      transaction: tx,
    };
  }

  /** ارزیابی و ارتقای خودکار رتبه وفاداری مشتری بر مبنای تنظیمات کارفرما */
  async evaluateCustomerTier(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { loyaltyTier: true },
    });
    if (!customer) return;

    const settings = await this.getSettings();
    if (!settings.isClubActive) return;

    // محاسبه کل گردش مالی از فاکتورهای فروش تسویه شده
    const invoiceAgg = await this.prisma.saleInvoice.aggregate({
      where: { customerId, status: { not: 'CANCELLED' } },
      _sum: { total: true },
    });
    const totalSpend = invoiceAgg._sum?.total || 0;

    const tiers = await this.prisma.customerLoyaltyTier.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'desc' }, // از بالاترین سطح به پایین
    });

    let eligibleTier = tiers[tiers.length - 1] || null; // پیش‌فرض کمترین سطح

    for (const t of tiers) {
      let isEligible = false;
      if (settings.scoringBasis === 'FINANCIAL') {
        isEligible = totalSpend >= t.minSpend;
      } else if (settings.scoringBasis === 'VOLUME') {
        isEligible = customer.totalAreaPurchased >= t.minAreaSqM;
      } else {
        // COMBINED: هر کدام که پاس شود
        isEligible = totalSpend >= t.minSpend || customer.totalAreaPurchased >= t.minAreaSqM;
      }

      if (isEligible) {
        eligibleTier = t;
        break;
      }
    }

    if (eligibleTier && eligibleTier.id !== customer.loyaltyTierId) {
      await this.prisma.customer.update({
        where: { id: customerId },
        data: { loyaltyTierId: eligibleTier.id },
      });
    }
  }
}
