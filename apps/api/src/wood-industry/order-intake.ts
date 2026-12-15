import { BadRequestException } from '@nestjs/common';
import { IntakeStage, Prisma } from '@prisma/client';

export const VALID_INTAKE_STAGES = new Set<string>([
  IntakeStage.AWAITING_MEASUREMENT,
  IntakeStage.ESTIMATE,
  IntakeStage.READY_TO_QUOTE,
  IntakeStage.QUOTED,
  IntakeStage.CONFIRMED,
  IntakeStage.RELEASED,
  IntakeStage.LOST,
]);

export interface OrderStageLike {
  status?: string | null;
  intakeStage?: IntakeStage | string | null;
  initialMaterials?: Prisma.JsonValue | null;
  quoteValidUntil?: Date | string | null;
  depositRequired?: number | null;
}

/** تبدیل تعداد روز اعتبار (پیش‌فرض ۷ روز) به تاریخ انقضای پیش‌فاکتور. */
export function computeQuoteValidUntil(
  validityDays?: number,
  now: Date = new Date(),
): Date {
  const days = Math.max(1, Math.round(Number(validityDays) || 7));
  return new Date(now.getTime() + days * 86_400_000);
}

/** آیا تاریخ اعتبار پیش‌فاکتور سپری شده است (فقط هشدار؛ تغییر وضعیت خودکار ندارد). */
export function isQuoteExpired(
  quoteValidUntil?: Date | string | null,
  now: Date = new Date(),
): boolean {
  if (!quoteValidUntil) return false;
  const ts = new Date(quoteValidUntil).getTime();
  return Number.isFinite(ts) && ts < now.getTime();
}

/** استخراج مرحله مؤثر چرخه سفارش (اولویت با intakeStage و بازگشت به فیلدهای قدیمی). */
export function effectiveIntakeStage(order: OrderStageLike): IntakeStage {
  if (order.intakeStage && VALID_INTAKE_STAGES.has(String(order.intakeStage))) {
    return order.intakeStage as IntakeStage;
  }
  if (order.status && order.status !== 'DRAFT') {
    return IntakeStage.RELEASED;
  }
  const specs = (order.initialMaterials ?? null) as Prisma.JsonObject | null;
  if (specs?.technicalReadinessStatus === 'NEEDS_MEASUREMENT') {
    return IntakeStage.AWAITING_MEASUREMENT;
  }
  if (specs?.technicalReadinessStatus === 'PRELIMINARY_ESTIMATE') {
    return IntakeStage.ESTIMATE;
  }
  return IntakeStage.READY_TO_QUOTE;
}

/**
 * بررسی واحدِ «در انتظار طراحی/اندازه‌گیری»:
 * اول `intakeStage` را بررسی می‌کند و برای سفارش‌های قدیمیِ بدون `intakeStage`
 * به فیلدهای JSON (`initialMaterials`) برمی‌گردد.
 */
export function isOrderDesignPending(
  orderOrSpecs?: OrderStageLike | Prisma.JsonObject | null,
): boolean {
  if (!orderOrSpecs) return false;
  const maybeOrder = orderOrSpecs as OrderStageLike;
  if (maybeOrder.intakeStage) {
    return (
      maybeOrder.intakeStage === IntakeStage.AWAITING_MEASUREMENT ||
      maybeOrder.intakeStage === IntakeStage.ESTIMATE
    );
  }
  const specs = (
    'initialMaterials' in maybeOrder
      ? maybeOrder.initialMaterials
      : orderOrSpecs
  ) as Prisma.JsonObject | null | undefined;
  return (
    specs?.technicalReadinessStatus === 'NEEDS_MEASUREMENT' ||
    specs?.technicalReadinessStatus === 'PRELIMINARY_ESTIMATE' ||
    specs?.pricingStatus === 'PENDING_MEASUREMENT'
  );
}

/** محاسبه وضعیت اولیه چرخه سفارش هنگام ثبت و رد فاکتور قطعی برای ابعاد تأییدنشده. */
export function computeInitialIntakeState(
  dto: {
    initialMaterials?: any;
    isProforma?: boolean;
    salePrice?: number | null;
    depositRequired?: number | null;
    validityDays?: number;
  },
  now: Date = new Date(),
): {
  intakeStage: IntakeStage;
  isProforma: boolean;
  quoteValidUntil: Date | null;
  salePrice: number | null;
  depositRequired: number | null;
} {
  const readiness = dto.initialMaterials?.technicalReadinessStatus as
    | string
    | undefined;

  if (
    dto.isProforma === false &&
    (readiness === 'NEEDS_MEASUREMENT' || readiness === 'PRELIMINARY_ESTIMATE')
  ) {
    throw new BadRequestException({
      error: 'FINAL_INVOICE_REQUIRES_CONFIRMED_DIMENSIONS',
      message:
        'برای صدور فاکتور قطعی، ابعاد و مشخصات فنی سفارش باید ابتدا اندازه‌گیری و تأیید شوند.',
    });
  }

  const hasSalePrice =
    dto.salePrice !== undefined &&
    dto.salePrice !== null &&
    Number(dto.salePrice) > 0;
  const salePrice = hasSalePrice ? Number(dto.salePrice) : null;
  const depositRequired =
    dto.depositRequired !== undefined && dto.depositRequired !== null
      ? Number(dto.depositRequired)
      : null;

  if (readiness === 'NEEDS_MEASUREMENT') {
    return {
      intakeStage: IntakeStage.AWAITING_MEASUREMENT,
      isProforma: dto.isProforma ?? true,
      quoteValidUntil: null,
      salePrice,
      depositRequired,
    };
  }

  if (readiness === 'PRELIMINARY_ESTIMATE') {
    return {
      intakeStage: IntakeStage.ESTIMATE,
      isProforma: dto.isProforma ?? true,
      quoteValidUntil: null,
      salePrice,
      depositRequired,
    };
  }

  if (!hasSalePrice) {
    return {
      intakeStage: IntakeStage.READY_TO_QUOTE,
      isProforma: Boolean(dto.isProforma),
      quoteValidUntil: null,
      salePrice: null,
      depositRequired,
    };
  }

  if (dto.isProforma) {
    return {
      intakeStage: IntakeStage.QUOTED,
      isProforma: true,
      quoteValidUntil: computeQuoteValidUntil(dto.validityDays, now),
      salePrice,
      depositRequired,
    };
  }

  return {
    intakeStage: IntakeStage.CONFIRMED,
    isProforma: false,
    quoteValidUntil: null,
    salePrice,
    depositRequired,
  };
}

/** دلیل فارسی عدم آزادسازی خودکار سفارش هنگام ثبت پرداخت (یا null اگر مجاز است). */
export function describePaymentReleaseBlock(
  order: OrderStageLike,
  totalPaid: number,
): string | null {
  if (order.status && order.status !== 'DRAFT') return null;

  const stage = effectiveIntakeStage(order);
  if (isOrderDesignPending(order)) {
    return 'سفارش هنوز در انتظار تکمیل اندازه‌گیری یا برآورد نهایی است؛ پرداخت ثبت شد ولی وارد خط تولید نشد.';
  }
  if (stage === IntakeStage.LOST) {
    return 'سفارش به عنوان از دست رفته ثبت شده است و وارد خط تولید نشد.';
  }
  if (stage !== IntakeStage.CONFIRMED) {
    return stage === IntakeStage.QUOTED
      ? 'سفارش هنوز در مرحله پیش‌فاکتور است و تأیید قطعی نشده؛ پرداخت ثبت شد ولی وارد خط تولید نشد.'
      : 'سفارش هنوز به تأیید نهایی (فاکتور قطعی) نرسیده است؛ پرداخت ثبت شد ولی وارد خط تولید نشد.';
  }

  const requiredDeposit = Number(order.depositRequired ?? 0);
  if (requiredDeposit > 0 && totalPaid < requiredDeposit) {
    return `مجموع پرداختی (${totalPaid.toLocaleString('fa-IR')}) از بیعانه مقرر (${requiredDeposit.toLocaleString('fa-IR')}) کمتر است؛ سفارش تا تکمیل بیعانه وارد خط تولید نمی‌شود.`;
  }
  if (requiredDeposit <= 0 && totalPaid <= 0) {
    return 'برای آزادسازی خودکار تولید، مبلغ پرداخت باید بیشتر از صفر باشد.';
  }

  return null;
}

/** تفکیک نام کامل مشتری/همکار به نام و نام خانوادگی مطابق رفتار فرم ثبت سفارش. */
export function splitPersonName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] || fullName.trim();
  const lastName = parts.slice(1).join(' ') || '—';
  return { firstName, lastName };
}
