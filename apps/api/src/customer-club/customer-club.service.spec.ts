import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { CustomerClubService } from './customer-club.service';
import {
  AdjustCustomerPointsDto,
  UpdateClubSettingsDto,
  UpdateLoyaltyTierDto,
} from './dto/customer-club.dto';

describe('CustomerClubService (Bugs 33 & 34)', () => {
  const makeHarness = (initialPoints = 20) => {
    let points = initialPoints;
    const txLogs: any[] = [];
    const settingsRow = {
      id: 'singleton',
      scoringBasis: 'COMBINED',
      pointsPerRial: 0.0001,
      pointsPerSheet: 5,
      pointToRialRate: 1000,
      maxDiscountPercent: 30,
      onTimePaymentBonus: 25,
      referralPoints: 50,
      isClubActive: true,
    };

    const prisma: any = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      customerClubSettings: {
        findUnique: jest.fn().mockResolvedValue(settingsRow),
        upsert: jest.fn(async ({ create }: any) => create),
      },
      customerLoyaltyTier: {
        create: jest.fn(async ({ data }: any) => ({ id: 'tier-1', ...data })),
        update: jest.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
        findMany: jest.fn().mockResolvedValue([]),
      },
      saleInvoice: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: 0 } }),
      },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          loyaltyPoints: points,
          loyaltyTierId: null,
          loyaltyTier: null,
          totalAreaPurchased: 0,
        })),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const required = where?.loyaltyPoints?.gte ?? 0;
          if (points < required) return { count: 0 };
          if (data?.loyaltyPoints?.decrement) {
            points -= data.loyaltyPoints.decrement;
          }
          return { count: 1 };
        }),
        update: jest.fn(async ({ data }: any) => {
          if (data?.loyaltyPoints?.increment) {
            points += data.loyaltyPoints.increment;
          }
          return { id: 'cust-1', loyaltyPoints: points };
        }),
      },
      customerWalletTransaction: {
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `wtx-${txLogs.length + 1}`, ...data };
          txLogs.push(row);
          return row;
        }),
      },
      $transaction: jest.fn(async (arg: any) => {
        if (typeof arg === 'function') return arg(prisma);
        return Promise.all(arg);
      }),
    };

    return {
      prisma,
      txLogs,
      getPoints: () => points,
      service: new CustomerClubService(prisma),
    };
  };

  it('DTOهای باشگاه مشتریان ترتیب سطح، ضریب ریالی و فیلدهای امتیاز را اعتبارسنجی می‌کنند (باگ ۳۳)', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });

    await expect(
      pipe.transform(
        {
          name: 'VIP',
          color: '#f59e0b',
          minSpend: 0,
          minAreaSqM: 0,
          discountPercent: 10,
          pointsMultiplier: 1.5,
          sortOrder: 1,
        },
        { type: 'body', metatype: UpdateLoyaltyTierDto },
      ),
    ).resolves.toMatchObject({ sortOrder: 1 });

    await expect(
      pipe.transform(
        {
          name: 'بدون ترتیب',
          color: '#f59e0b',
          minSpend: 0,
          minAreaSqM: 0,
          discountPercent: 10,
          pointsMultiplier: 1.5,
        },
        { type: 'body', metatype: UpdateLoyaltyTierDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        {
          scoringBasis: 'COMBINED',
          pointsPerRial: 0.0002,
          pointsPerSheet: 5,
          pointToRialRate: 1000,
          maxDiscountPercent: 30,
          onTimePaymentBonus: 25,
          referralPoints: 50,
          isClubActive: true,
        },
        { type: 'body', metatype: UpdateClubSettingsDto },
      ),
    ).resolves.toMatchObject({ pointsPerRial: 0.0002 });

    await expect(
      pipe.transform(
        { points: -10, notes: 'کسر دستی' },
        { type: 'body', metatype: AdjustCustomerPointsDto },
      ),
    ).resolves.toEqual({ points: -10, notes: 'کسر دستی' });
  });

  it('کسر بیش از موجودی امتیاز را رد می‌کند تا تراکنش و مانده مغایرت نگیرند (باگ ۳۴)', async () => {
    const { service, txLogs, getPoints } = makeHarness(20);

    await expect(
      service.adjustCustomerPoints('cust-1', {
        points: -50,
        notes: 'کسر غیرمجاز ۵۰ امتیازی',
      }),
    ).rejects.toMatchObject({
      message: 'موجودی امتیاز کافی نیست',
    });
    expect(getPoints()).toBe(20);
    expect(txLogs).toHaveLength(0);
  });

  it('کسر هم‌زمان امتیاز وقتی موجودی هم‌زمان کم شده باشد با updateMany متوقف می‌شود و منفی نمی‌شود (باگ ۳۴)', async () => {
    const { service, prisma, txLogs, getPoints } = makeHarness(20);
    prisma.customer.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.adjustCustomerPoints('cust-1', {
        points: -15,
        notes: 'درخواست هم‌زمان',
      }),
    ).rejects.toMatchObject({
      message: 'موجودی امتیاز کافی نیست',
    });
    expect(getPoints()).toBe(20);
    expect(txLogs).toHaveLength(0);

    // کسر مجاز و افزایش مجاز هر دو تاریخچه دقیق می‌سازند
    const resDeduct = await service.adjustCustomerPoints('cust-1', {
      points: -15,
      notes: 'استفاده از امتیاز',
    });
    expect(resDeduct.newPoints).toBe(5);
    expect(txLogs[0].points).toBe(-15);

    const resAdd = await service.adjustCustomerPoints('cust-1', {
      points: 30,
      notes: 'پاداش تسویه',
    });
    expect(resAdd.newPoints).toBe(35);
    expect(txLogs[1].points).toBe(30);

    prisma.customer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.adjustCustomerPoints('missing', { points: 10, notes: 'تست' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
