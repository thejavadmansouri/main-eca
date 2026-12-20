import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  OnlineOrderStatus,
  OnlinePayMethod,
  PaymentAttemptStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { StorefrontCatalogService } from './storefront-catalog.service';
import { convertMoney } from '../common/money';

export interface StartPaymentResult {
  attemptId: string;
  orderId: string;
  orderNumber: number;
  authority: string;
  amountToman: number;
  provider: 'zarinpal' | 'sandbox';
  /** آدرسی که مرورگر مشتری باید به آن هدایت شود. */
  paymentUrl: string;
}

export interface VerifyPaymentResult {
  ok: boolean;
  alreadyVerified?: boolean;
  orderId: string;
  orderNumber: number;
  status: PaymentAttemptStatus;
  refId: string | null;
  message: string;
}

/**
 * درگاه پرداخت اینترنتی فروشگاه (`/shop/orders/:id/pay` و `/shop/payments/verify`).
 *
 * - اگر `ZARINPAL_MERCHANT_ID` در محیط ست شده باشد، به درگاه رسمی زرین‌پال وصل می‌شود.
 * - در غیر این صورت (محیط توسعه / دمو / LAN)، به درگاه شبیه‌ساز داخلی سایت
 *   (`/shop/payment/gateway?authority=...`) هدایت می‌شود و چرخه‌ی کاملِ
 *   `STARTED -> SUCCEEDED | CANCELLED | FAILED` را روی جدول `PaymentAttempt` و
 *   `OnlineOrderEvent` ثبت می‌کند.
 */
@Injectable()
export class StorefrontPaymentService {
  private readonly log = new Logger('StorefrontPayment');

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: StorefrontCatalogService,
    private readonly events: EventsGateway,
  ) {}

  async startPayment(
    siteCustomerId: string,
    orderId: string,
    callbackOrigin?: string,
  ): Promise<StartPaymentResult> {
    const shop = await this.catalog.settings();

    const order = await this.prisma.onlineOrder.findFirst({
      where: { id: orderId, siteCustomerId },
      include: {
        payments: {
          where: { status: PaymentAttemptStatus.SUCCEEDED },
          take: 1,
        },
      },
    });

    if (!order) {
      throw new NotFoundException({
        error: 'ORDER_NOT_FOUND',
        message: 'سفارش پیدا نشد',
      });
    }

    if (order.status === OnlineOrderStatus.CANCELLED) {
      throw new BadRequestException({
        error: 'ORDER_CANCELLED',
        message: 'این سفارش لغو شده و قابل پرداخت نیست',
      });
    }

    if (order.payments.length > 0) {
      throw new BadRequestException({
        error: 'ALREADY_PAID',
        message: 'این سفارش قبلاً پرداخت شده است',
      });
    }

    if (order.total <= 0) {
      throw new BadRequestException({
        error: 'ZERO_AMOUNT',
        message: 'مبلغ قابل پرداخت صفر است',
      });
    }

    // اگر مشتری قبلاً پرداخت در محل یا کارت‌به‌کارت زده بود و الان دکمه پرداخت آنلاین را زده،
    // روش پرداخت را به درگاه تغییر می‌دهیم.
    if (order.payMethod !== OnlinePayMethod.GATEWAY) {
      await this.prisma.onlineOrder.update({
        where: { id: order.id },
        data: { payMethod: OnlinePayMethod.GATEWAY },
      });
    }

    const amountToman = Math.round(
      convertMoney(order.total, shop.unit, 'TOMAN'),
    );
    const amountRial = amountToman * 10;

    const merchantId = process.env.ZARINPAL_MERCHANT_ID?.trim();
    const safeOrigin = this.sanitizeOrigin(callbackOrigin);

    if (merchantId) {
      try {
        const callbackUrl = `${safeOrigin}/shop/payment/gateway?orderId=${encodeURIComponent(order.id)}`;
        const res = await fetch(
          'https://api.zarinpal.com/pg/v4/payment/request.json',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              merchant_id: merchantId,
              amount: amountRial,
              callback_url: callbackUrl,
              description: `پرداخت سفارش آنلاین #${order.number} — ${shop.name}`,
              metadata: { mobile: order.receiverPhone },
            }),
          },
        );
        const payload = (await res.json()) as {
          data?: { code?: number; authority?: string };
        };
        const authority = payload?.data?.authority;
        if (payload?.data?.code === 100 && authority) {
          const attempt = await this.prisma.paymentAttempt.create({
            data: {
              orderId: order.id,
              provider: 'zarinpal',
              amount: order.total,
              authority,
              status: PaymentAttemptStatus.STARTED,
            },
          });
          return {
            attemptId: attempt.id,
            orderId: order.id,
            orderNumber: order.number,
            authority,
            amountToman,
            provider: 'zarinpal',
            paymentUrl: `https://www.zarinpal.com/pg/StartPay/${encodeURIComponent(authority)}`,
          };
        }
      } catch (err) {
        this.log.warn(
          `خطا در اتصال به زرین‌پال برای سفارش #${order.number}: ${err instanceof Error ? err.message : '?'}`,
        );
      }
      throw new BadRequestException({
        error: 'GATEWAY_UNAVAILABLE',
        message: 'اتصال به درگاه پرداخت بانکی برقرار نشد. لطفاً دقایقی دیگر دوباره تلاش کنید.',
      });
    }

    const allowSandbox =
      process.env.NODE_ENV !== 'production' &&
      process.env.STOREFRONT_ALLOW_SANDBOX === 'true';
    if (!allowSandbox) {
      throw new BadRequestException({
        error: 'GATEWAY_NOT_CONFIGURED',
        message: 'درگاه پرداخت آنلاین برای فروشگاه فعال یا پیکربندی نشده است.',
      });
    }

    // حالت درگاه شبیه‌ساز داخلی (فقط در محیط غیرتولیدی با STOREFRONT_ALLOW_SANDBOX=true)
    const authority = `KRD-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
    const attempt = await this.prisma.paymentAttempt.create({
      data: {
        orderId: order.id,
        provider: 'sandbox',
        amount: order.total,
        authority,
        status: PaymentAttemptStatus.STARTED,
      },
    });

    const query = new URLSearchParams({
      authority,
      orderId: order.id,
      orderNumber: String(order.number),
      amount: String(amountToman),
    });

    return {
      attemptId: attempt.id,
      orderId: order.id,
      orderNumber: order.number,
      authority,
      amountToman,
      provider: 'sandbox',
      paymentUrl: `/shop/payment/gateway?${query.toString()}`,
    };
  }

  async verifyPayment(
    siteCustomerId: string,
    authority: string,
    outcome: 'OK' | 'NOK' = 'OK',
  ): Promise<VerifyPaymentResult> {
    const cleanAuth = authority.trim();
    if (!cleanAuth) {
      throw new BadRequestException({
        error: 'BAD_AUTHORITY',
        message: 'شناسه‌ی تراکنش معتبر نیست',
      });
    }

    const attempt = await this.prisma.paymentAttempt.findUnique({
      where: { authority: cleanAuth },
      include: {
        order: {
          select: {
            id: true,
            number: true,
            total: true,
            status: true,
            siteCustomerId: true,
          },
        },
      },
    });

    if (!attempt || attempt.order.siteCustomerId !== siteCustomerId) {
      throw new NotFoundException({
        error: 'PAYMENT_NOT_FOUND',
        message: 'تراکنش پرداخت پیدا نشد',
      });
    }

    // Idempotent: اگر قبلاً تأیید شده، همان کد رهگیری را برگردان.
    if (attempt.status === PaymentAttemptStatus.SUCCEEDED) {
      return {
        ok: true,
        alreadyVerified: true,
        orderId: attempt.order.id,
        orderNumber: attempt.order.number,
        status: PaymentAttemptStatus.SUCCEEDED,
        refId: attempt.refId,
        message: 'پرداخت شما با موفقیت تأیید شده است',
      };
    }

    if (outcome !== 'OK') {
      await this.prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: PaymentAttemptStatus.CANCELLED,
          failReason: 'انصراف مشتری در صفحه درگاه پرداخت',
          settledAt: new Date(),
        },
      });
      return {
        ok: false,
        orderId: attempt.order.id,
        orderNumber: attempt.order.number,
        status: PaymentAttemptStatus.CANCELLED,
        refId: null,
        message: 'پرداخت توسط کاربر لغو شد؛ سفارش شما ثبت است و می‌توانید مجدداً پرداخت کنید.',
      };
    }

    let refId = `${Math.floor(10000000 + Math.random() * 89999999)}`;

    if (attempt.provider === 'sandbox') {
      const allowSandbox =
        process.env.NODE_ENV !== 'production' &&
        process.env.STOREFRONT_ALLOW_SANDBOX === 'true';
      if (!allowSandbox) {
        throw new BadRequestException({
          error: 'SANDBOX_DISABLED',
          message: 'درگاه آزمایشی در محیط عملیاتی غیرفعال است.',
        });
      }
    }

    if (attempt.provider === 'zarinpal') {
      const shop = await this.catalog.settings();
      const merchantId = process.env.ZARINPAL_MERCHANT_ID?.trim();
      const amountRial =
        Math.round(convertMoney(attempt.amount, shop.unit, 'TOMAN')) * 10;

      if (!merchantId) {
        throw new BadRequestException({
          error: 'GATEWAY_MISCONFIGURED',
          message: 'تنظیمات درگاه پرداخت ناقص است',
        });
      }

      const res = await fetch(
        'https://api.zarinpal.com/pg/v4/payment/verify.json',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchant_id: merchantId,
            amount: amountRial,
            authority: cleanAuth,
          }),
        },
      );
      const payload = (await res.json()) as {
        data?: { code?: number; ref_id?: number | string };
      };
      const code = payload?.data?.code;
      if (code !== 100 && code !== 101) {
        await this.prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: PaymentAttemptStatus.FAILED,
            failReason: `کد خطای درگاه: ${code ?? 'نامشخص'}`,
            settledAt: new Date(),
          },
        });
        return {
          ok: false,
          orderId: attempt.order.id,
          orderNumber: attempt.order.number,
          status: PaymentAttemptStatus.FAILED,
          refId: null,
          message: 'تأیید تراکنش از سمت بانک ناموفق بود. در صورت کسر وجه، تا ۷۲ ساعت به حساب برمی‌گردد.',
        };
      }
      refId = String(payload?.data?.ref_id ?? refId);
    }

    await this.prisma.$transaction([
      this.prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: PaymentAttemptStatus.SUCCEEDED,
          refId,
          settledAt: new Date(),
        },
      }),
      this.prisma.onlineOrderEvent.create({
        data: {
          orderId: attempt.order.id,
          status: attempt.order.status,
          note: `پرداخت آنلاین موفق — کد پیگیری: ${refId}`,
        },
      }),
    ]);

    this.events.broadcast({
      type: 'online-order.paid',
      orderId: attempt.order.id,
    });

    return {
      ok: true,
      orderId: attempt.order.id,
      orderNumber: attempt.order.number,
      status: PaymentAttemptStatus.SUCCEEDED,
      refId,
      message: 'پرداخت با موفقیت انجام شد و سفارش شما در صف آماده‌سازی قرار گرفت.',
    };
  }

  private sanitizeOrigin(origin?: string): string {
    if (origin && /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(origin.trim())) {
      return origin.trim();
    }
    return process.env.SITE_PUBLIC_URL?.trim() || 'http://localhost:3002';
  }
}
