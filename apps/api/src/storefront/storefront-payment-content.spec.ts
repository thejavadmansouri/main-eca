import { BadRequestException } from '@nestjs/common';
import {
  OnlineOrderStatus,
  OnlinePayMethod,
  PaymentAttemptStatus,
} from '@prisma/client';
import { StorefrontPaymentService } from './storefront-payment.service';
import { StorefrontContentService } from './storefront-content.service';

describe('StorefrontPaymentService & StorefrontContentService', () => {
  it('blocks sandbox payment unless STOREFRONT_ALLOW_SANDBOX=true and allows explicit non-prod sandbox with refId and event', async () => {
    const prisma: any = {
      onlineOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord-1',
          number: 205,
          siteCustomerId: 'cust-1',
          status: OnlineOrderStatus.PLACED,
          payMethod: OnlinePayMethod.GATEWAY,
          total: 1500000,
          receiverPhone: '09121112233',
          payments: [],
        }),
        update: jest.fn(),
      },
      paymentAttempt: {
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: 'att-1',
          ...data,
        })),
        findUnique: jest.fn().mockResolvedValue({
          id: 'att-1',
          provider: 'sandbox',
          amount: 1500000,
          status: PaymentAttemptStatus.STARTED,
          refId: null,
          order: {
            id: 'ord-1',
            number: 205,
            total: 1500000,
            status: OnlineOrderStatus.PLACED,
            siteCustomerId: 'cust-1',
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      onlineOrderEvent: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };

    const catalog: any = {
      settings: jest.fn().mockResolvedValue({
        name: 'پلاس چوب',
        unit: 'TOMAN',
      }),
    };
    const events: any = { broadcast: jest.fn() };

    const svc = new StorefrontPaymentService(prisma, catalog, events);

    const prevSandbox = process.env.STOREFRONT_ALLOW_SANDBOX;
    delete process.env.STOREFRONT_ALLOW_SANDBOX;
    await expect(svc.startPayment('cust-1', 'ord-1')).rejects.toThrow(
      BadRequestException,
    );

    process.env.STOREFRONT_ALLOW_SANDBOX = 'true';
    try {
      const started = await svc.startPayment('cust-1', 'ord-1');
      expect(started.provider).toBe('sandbox');
      expect(started.authority).toMatch(/^KRD-/);
      expect(started.paymentUrl).toContain('/shop/payment/gateway?');

      const verified = await svc.verifyPayment('cust-1', started.authority, 'OK');
      expect(verified.ok).toBe(true);
      expect(verified.status).toBe(PaymentAttemptStatus.SUCCEEDED);
      expect(verified.refId).toBeTruthy();
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'online-order.paid',
          orderId: 'ord-1',
        }),
      );
    } finally {
      if (prevSandbox === undefined) {
        delete process.env.STOREFRONT_ALLOW_SANDBOX;
      } else {
        process.env.STOREFRONT_ALLOW_SANDBOX = prevSandbox;
      }
    }
  });

  it('serves published database articles and computes custom sheet cut inquiries', async () => {
    const sampleRow = {
      id: 'art-1',
      kind: 'ARTICLE',
      slug: 'real-db-article',
      title: 'مقاله ثبت‌شده در دیتابیس',
      excerpt: 'خلاصه مقاله واقعی',
      body: 'متن کامل مقاله ثبت‌شده توسط مدیر سایت در دیتابیس که بیش از صد کاراکتر طول دارد و بدون هیچ داده نمونه پیش‌فرضی خوانده می‌شود.',
      coverImage: null,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      createdAt: new Date(),
    };
    const prisma: any = {
      shopContent: {
        findMany: jest.fn().mockResolvedValue([sampleRow]),
        findFirst: jest.fn().mockResolvedValue(sampleRow),
      },
    };
    const events: any = { broadcast: jest.fn() };

    const svc = new StorefrontContentService(prisma, events);

    const articles = await svc.listArticles();
    expect(articles.length).toBe(1);

    const first = await svc.getArticle('real-db-article');
    expect(first.body.length).toBeGreaterThan(80);

    const inquiry = await svc.submitCustomInquiry({
      customerName: 'کابینت مدرن',
      customerPhone: '09123334455',
      lines: [
        {
          itemType: 'MDF_CUT',
          materialCode: 'پاک‌چوب ۱۲۱',
          lengthMm: 1000,
          widthMm: 500,
          quantity: 4,
          edgeBanding: 'ALL_4_2MM',
          grainDirection: true,
        },
      ],
    });
    expect(inquiry.ok).toBe(true);
    expect(inquiry.totalPieces).toBe(4);
    expect(inquiry.totalAreaM2).toBe(2);
    expect(inquiry.totalEdgeMeters).toBe(12);
    expect(inquiry.estimatedSheets).toBe(1);

    await expect(
      svc.submitCustomInquiry({
        customerName: 'تست',
        customerPhone: '09123334455',
        lines: [],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
