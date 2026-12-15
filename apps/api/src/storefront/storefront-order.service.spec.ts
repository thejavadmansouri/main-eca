import { BadRequestException } from '@nestjs/common';
import { OnlineOrderStatus } from '@prisma/client';
import { CouponService } from './coupon.service';
import { StorefrontOrderService } from './storefront-order.service';

describe('StorefrontOrderService checkout & cancel (#70)', () => {
  function makeDeps() {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      onlineOrder: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'ord-1', number: 101 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
      },
      onlineOrderLine: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'prod-1',
            name: 'فیلتر روغن',
            unit: 'عدد',
            prices: [{ salePrice: 100000 }],
            inventories: [{ quantity: 5 }],
          },
        ]),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }),
      },
      coupon: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cp-1',
          code: 'OFF10',
          type: 'PERCENT',
          value: 10,
          minSubtotal: 0,
          maxDiscount: null,
          usageLimit: 1,
          usedCount: 0,
          perCustomer: null,
          startsAt: null,
          expiresAt: null,
          isActive: true,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((fn: any) => fn(tx)),
      onlineOrder: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-1',
          number: 101,
          status: OnlineOrderStatus.PLACED,
          subtotal: 200000,
          shippingFee: 0,
          discount: 20000,
          couponCode: 'OFF10',
          total: 180000,
          payMethod: 'ON_DELIVERY',
          receiverName: 'علی',
          receiverPhone: '09121112233',
          address: 'تهران',
          note: null,
          rejectReason: null,
          createdAt: new Date(),
          decidedAt: null,
          lines: [],
        }),
      },
      shopSettings: {
        findUnique: jest.fn().mockResolvedValue({ phone: null }),
      },
    };

    const catalog = {
      assertOnline: jest.fn().mockResolvedValue({
        enabled: true,
        storedUnit: 'TOMAN',
        unit: 'TOMAN',
        shippingFee: 0,
        freeShipOver: 0,
      }),
    };
    const events = { broadcast: jest.fn() };
    const coupons = new CouponService(prisma as any);
    const sms = { sendText: jest.fn().mockResolvedValue({ ok: true }) };
    const service = new StorefrontOrderService(
      prisma as any,
      catalog as any,
      events as any,
      coupons,
      sms as any,
    );

    return { service, prisma, tx };
  }

  it('executes stock check, atomic coupon claim, and order creation inside $transaction', async () => {
    const { service, prisma, tx } = makeDeps();
    await service.create('sc-1', {
      receiverName: 'علی',
      receiverPhone: '09121112233',
      address: 'تهران',
      couponCode: 'OFF10',
      lines: [{ productId: 'prod-1', quantity: 2 }],
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.coupon.updateMany).toHaveBeenCalledWith({
      where: { id: 'cp-1', usedCount: { lt: 1 } },
      data: { usedCount: { increment: 1 } },
    });
    expect(tx.onlineOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          couponId: 'cp-1',
          couponCode: 'OFF10',
          discount: 20000,
          total: 180000,
        }),
      }),
    );
  });

  it('rejects checkout if atomic coupon usage claim returns count 0', async () => {
    const { service, tx } = makeDeps();
    tx.coupon.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.create('sc-1', {
        receiverName: 'علی',
        receiverPhone: '09121112233',
        address: 'تهران',
        couponCode: 'OFF10',
        lines: [{ productId: 'prod-1', quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.onlineOrder.create).not.toHaveBeenCalled();
  });

  it('decrements coupon.usedCount when cancelling a PLACED order with coupon', async () => {
    const { service, tx } = makeDeps();
    tx.onlineOrder.findFirst.mockResolvedValueOnce({
      id: 'ord-1',
      couponId: 'cp-1',
    });

    await service.cancel('sc-1', 'ord-1');

    expect(tx.coupon.updateMany).toHaveBeenCalledWith({
      where: { id: 'cp-1', usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
  });
});
