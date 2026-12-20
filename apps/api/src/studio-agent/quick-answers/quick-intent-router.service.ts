import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import {
  addDays,
  endOfDay,
  format as formatJalali,
  startOfDay,
  startOfMonth,
} from 'date-fns-jalali';
import { convertMoney, CurrencyUnit } from '../../common/money';
import { normalizePersian } from '../../engine/utils/persian-normalize';
import { PrismaService } from '../../prisma/prisma.service';
import { StudioToolActor } from '../studio-tools.service';

export interface QuickAnswerResult {
  handled: true;
  intent: string;
  reply: string;
  draftId?: string | null;
}

const INTAKE_STAGE_LABELS_FA: Record<string, string> = {
  AWAITING_MEASUREMENT: 'در انتظار اندازه‌گیری',
  ESTIMATE: 'برآورد تخمینی',
  READY_TO_QUOTE: 'آماده قیمت‌گذاری',
  QUOTED: 'پیش‌فاکتور استعلامی',
  CONFIRMED: 'قطعی / تایید شده',
  RELEASED: 'ارسال شده به خط تولید',
  LOST: 'از دست رفته',
};

const ORDER_STATUS_LABELS_FA: Record<string, string> = {
  DRAFT: 'پیش‌نویس',
  PLANNED: 'برنامه‌ریزی شده',
  IN_PROGRESS: 'در حال ساخت',
  QUALITY_CHECK: 'کنترل کیفیت',
  COMPLETED: 'تکمیل شده',
  CANCELLED: 'لغو شده',
};

const CHEQUE_STATUS_LABELS_FA: Record<string, string> = {
  IN_HAND: 'نزد ما',
  DEPOSITED: 'در جریان وصول',
  CASHED: 'وصول‌شده',
  BOUNCED: 'برگشت‌خورده',
  PASSED: 'خرج‌شده',
  RETURNED: 'عودت‌داده‌شده',
  CANCELLED: 'باطل‌شده',
};

const STOPWORDS = new Set([
  'وضعیت',
  'سفارش',
  'سفارشات',
  'سفارشهای',
  'مشتری',
  'اقای',
  'خانم',
  'شرکت',
  'مهندس',
  'به',
  'کجا',
  'رسید',
  'رسیده',
  'چی',
  'شد',
  'شده',
  'است',
  'هست',
  'لطفا',
  'بگو',
  'نشان',
  'بده',
  'چک',
  'کن',
  'مانده',
  'حساب',
  'بدهی',
  'بدهکار',
  'موجودی',
  'انبار',
  'کالا',
  'قطعه',
  'چند',
  'تا',
  'چقدر',
  'داریم',
  'قرار',
  'جلسه',
  'ایا',
  'دارم',
  'فلان',
  'امروز',
  'فردا',
  'هفته',
  'تعداد',
  'لیست',
  'کد',
]);

function formatToman(value: number): string {
  const rounded = Math.round(value);
  return `${Math.abs(rounded).toLocaleString('fa-IR')} تومان`;
}

function formatTehranTime(d: Date): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function formatJalaliDate(d: Date): string {
  try {
    return formatJalali(d, 'yyyy/MM/dd');
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function getTehranHour(d: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
    return Number(hourPart) % 24;
  } catch {
    return d.getHours();
  }
}

@Injectable()
export class QuickIntentRouterService {
  constructor(private readonly prisma: PrismaService) {}

  private async getStoredUnit(): Promise<CurrencyUnit> {
    try {
      const s = await this.prisma.shopSettings.findUnique({
        where: { id: 'singleton' },
        select: { storedUnit: true },
      });
      return s?.storedUnit === 'TOMAN' ? 'TOMAN' : 'RIAL';
    } catch {
      return 'RIAL';
    }
  }

  private extractSearchKeyword(normText: string): string {
    const cleaned = normText
      .replace(/[؟?!،,.()«»"':/\\]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
    return cleaned.slice(0, 3).join(' ').trim();
  }

  public isDesignOrProjectPrompt(rawText: string): boolean {
    const norm = normalizePersian(rawText).replace(/\u200c/g, ' ');
    if (norm.includes('توضیح پروژه') || norm.includes('project brief')) {
      return true;
    }
    const designWords = [
      'طراحی',
      'پیشنویس',
      'پیش نویس',
      'درب',
      'کشو',
      'نمای تخت',
      'هایگلاس',
      'ممبران',
      'روکش',
      'cnc',
      'استودیو',
      'لولا',
      'تایید کارفرما',
      'کافی بار',
      'جزیره',
      'کابینت',
      'کمد',
      'ستون',
      'قوس',
      'طاق',
      'کانتر',
      'کانترتاپ',
      'سینک',
      'پاخور',
      'تاج',
      'دکور',
      'ابشاری',
      'واترفال',
      'کپسولی',
      'فلووت',
      'فلوت',
      'شیاردار',
      'شیکر',
      'گولا',
      'جاگیلاسی',
      'قفسه',
      'شلف',
      'فارسی بر',
    ];
    return designWords.some((w) => norm.includes(w));
  }

  async tryHandle(params: {
    message: string;
    actor: StudioToolActor;
    mode?: string;
    draftId?: string | null;
  }): Promise<QuickAnswerResult | null> {
    const raw = params.message.trim();
    if (!raw || raw.startsWith('[PROJECT_BRIEF]')) {
      return null;
    }

    const norm = normalizePersian(raw);

    // 1) Cost question for current draft or AI usage (always allow regardless of mode)
    if (
      (norm.includes('هزینه') || norm.includes('مصرف')) &&
      (norm.includes('هوش مصنوعی') ||
        norm.includes('ای پی ای') ||
        norm.includes('api') ||
        norm.includes('توکن') ||
        (norm.includes('طراحی') &&
          (norm.includes('این') ||
            norm.includes('چقدر') ||
            norm.includes('لیست'))))
    ) {
      return this.handleDraftOrOverallAiCost(params.draftId);
    }

    // Never hijack studio design instructions or project briefs when in design/project_brief mode unless clearly asking general ERP questions
    if (
      params.mode === 'project_brief' ||
      (params.mode === 'design' &&
        !norm.startsWith('قرار') &&
        !norm.startsWith('چک') &&
        !norm.startsWith('راهنما'))
    ) {
      return null;
    }

    if (this.isDesignOrProjectPrompt(norm)) {
      return null;
    }

    // 2) Help / supported quick commands
    if (
      norm === 'راهنما' ||
      norm === 'کمک' ||
      norm === 'سوالات اماده' ||
      norm.includes('چه کارهایی بلدی') ||
      norm.includes('چی میتونم بپرسم')
    ) {
      return {
        handled: true,
        intent: 'help',
        reply: [
          '**⚡ سوالات آماده (بدون مصرف اعتبار هوش مصنوعی):**',
          '- «سفارش آقای رضایی به کجا رسیده؟» یا «وضعیت سفارش ORD-104»',
          '- «سفارش‌های عقب‌افتاده کدام‌ها هستند؟» یا «تحویل‌های امروز / فردا»',
          '- «آیا امروز ساعت ۱۴ قرار دارم؟» یا «برنامه قرارهای فردا»',
          '- «موجودی ورق MDF سفید چقدره؟»',
          '- «کسری‌های باز انبار چیا هستند؟»',
          '- «کارهای من چیا هستند؟»',
          '- «مانده حساب آقای محمدی چقدره؟» (ویژه مدیر/فروشنده)',
          '- «چک‌های سررسید این هفته / برگشتی» (ویژه مدیر)',
          '- «هزینه هوش مصنوعی این طراحی چقدر شده؟»',
          '',
          'برای طراحی درب و نما یا توضیح کامل پروژه، دکمه **«توضیح پروژه»** را بزنید یا مستقیم ابعاد و طرح را بنویسید.',
        ].join('\n'),
      };
    }

    // 3) Customer balance (ADMIN | MANAGER | SALES)
    if (
      norm.includes('مانده') ||
      norm.includes('بدهی') ||
      norm.includes('بدهکار') ||
      norm.includes('بستانکار') ||
      (norm.includes('حساب') && norm.includes('مشتری'))
    ) {
      if (
        params.actor.role !== Role.ADMIN &&
        params.actor.role !== Role.MANAGER &&
        params.actor.role !== Role.SALES
      ) {
        return {
          handled: true,
          intent: 'customer_balance',
          reply:
            'شما دسترسی مشاهده مانده حساب مالی مشتریان را ندارید (ویژه مدیر یا فروشنده).',
        };
      }
      return this.handleCustomerBalance(norm);
    }

    // 4) Cheques (ADMIN | MANAGER)
    if (/(^|\s)چک(ها|های)?(\s|$)/.test(norm)) {
      if (
        params.actor.role !== Role.ADMIN &&
        params.actor.role !== Role.MANAGER
      ) {
        return {
          handled: true,
          intent: 'cheques_due',
          reply: 'مشاهده چک‌های دریافتی و پرداختی فقط برای مدیر مجاز است.',
        };
      }
      return this.handleCheques(norm);
    }

    // 5) Appointments ("قرار امروز ساعت ۳ دارم؟", "جلسات فردا")
    if (
      norm.includes('قرار') ||
      norm.includes('جلسه') ||
      norm.includes('ملاقات') ||
      norm.includes('نوبت') ||
      (norm.includes('ساعت') &&
        (norm.includes('امروز') || norm.includes('فردا')))
    ) {
      return this.handleAppointments(norm, params.actor);
    }

    // 6) Overdue orders
    if (
      (norm.includes('سفارش') ||
        norm.includes('تولید') ||
        norm.includes('کار')) &&
      (norm.includes('عقب افتاده') ||
        norm.includes('تاخیر') ||
        norm.includes('دیرکرد'))
    ) {
      return this.handleOverdueOrders();
    }

    // 7) Orders due today/tomorrow/week
    if (
      (norm.includes('سفارش') || norm.includes('تحویل')) &&
      (norm.includes('امروز') ||
        norm.includes('فردا') ||
        norm.includes('هفته')) &&
      !norm.includes('به کجا') &&
      !norm.includes('وضعیت')
    ) {
      return this.handleOrdersDue(norm);
    }

    // 8) Specific order status by customer name or order number/code
    if (
      norm.includes('سفارش') &&
      (norm.includes('کجا') ||
        norm.includes('وضعیت') ||
        norm.includes('چی شد') ||
        norm.includes('مرحله') ||
        /ord[- ]?\d+/i.test(norm) ||
        /\d{2,}/.test(norm))
    ) {
      return this.handleOrderStatus(norm);
    }

    // 9) Inventory stock lookup
    if (
      norm.includes('موجودی') ||
      (norm.includes('انبار') &&
        (norm.includes('چند') ||
          norm.includes('چقدر') ||
          norm.includes('داریم')))
    ) {
      return this.handleInventoryStock(norm);
    }

    // 10) Open shortages
    if (norm.includes('کسری') || norm.includes('کمبود')) {
      return this.handleShortages();
    }

    // 11) My work tasks
    if (
      norm.includes('کارهای من') ||
      norm.includes('وظایف') ||
      norm.includes('تسک')
    ) {
      return this.handleMyTasks(params.actor);
    }

    return null;
  }

  private async handleDraftOrOverallAiCost(
    draftId?: string | null,
  ): Promise<QuickAnswerResult> {
    if (draftId) {
      const [agg, draft] = await Promise.all([
        this.prisma.aiUsageLog.aggregate({
          where: { draftId, source: { in: ['ai', 'webhook'] } },
          _sum: { costToman: true, totalTokens: true },
          _count: { _all: true },
        }),
        this.prisma.woodOrderDraft.findUnique({
          where: { id: draftId },
          select: { title: true, revision: true },
        }),
      ]);
      const costToman = Number(agg._sum.costToman ?? 0);
      const tokens = Number(agg._sum.totalTokens ?? 0);
      const calls = agg._count._all;
      return {
        handled: true,
        intent: 'draft_ai_cost',
        draftId,
        reply: [
          `📊 **هزینه هوش مصنوعی برای «${draft?.title ?? 'طراحی فعلی'}» (نسخه ${draft?.revision ?? 1}):**`,
          `- مجموع هزینه: **${Math.round(costToman).toLocaleString('fa-IR')} تومان**`,
          `- تعداد فراخوانی AI: ${calls.toLocaleString('fa-IR')} بار`,
          `- مجموع توکن مصرفی: ${tokens.toLocaleString('fa-IR')}`,
          'برای مشاهده جدول کامل طراحی‌ها و جزئیات هر فراخوانی: `/admin/settings/ai-usage`',
        ].join('\n'),
      };
    }

    const monthStart = startOfMonth(new Date());
    const agg = await this.prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: monthStart }, source: 'ai' },
      _sum: { costToman: true, totalTokens: true },
      _count: { _all: true },
    });

    return {
      handled: true,
      intent: 'draft_ai_cost',
      reply: [
        `📊 **گزارش مصرف هوش مصنوعی این ماه:**`,
        `- هزینه کل: **${Math.round(Number(agg._sum.costToman ?? 0)).toLocaleString('fa-IR')} تومان**`,
        `- تعداد فراخوانی AI: ${agg._count._all.toLocaleString('fa-IR')} بار (${Number(agg._sum.totalTokens ?? 0).toLocaleString('fa-IR')} توکن)`,
        '- لیست هزینه به تفکیک هر طراحی و جدول کامل در مسیر `/admin/settings/ai-usage` قابل مشاهده است.',
      ].join('\n'),
    };
  }

  private async handleCustomerBalance(
    norm: string,
  ): Promise<QuickAnswerResult> {
    const keyword = this.extractSearchKeyword(norm);
    if (!keyword) {
      return {
        handled: true,
        intent: 'customer_balance',
        reply:
          'لطفاً نام مشتری را بنویسید، مثلاً: «مانده حساب آقای محمدی چقدره؟»',
      };
    }

    const customers = await this.prisma.customer.findMany({
      where: {
        isActive: true,
        OR: [
          { searchName: { contains: keyword, mode: 'insensitive' } },
          { firstName: { contains: keyword, mode: 'insensitive' } },
          { lastName: { contains: keyword, mode: 'insensitive' } },
        ],
      },
      take: 5,
      select: { id: true, firstName: true, lastName: true },
    });

    if (customers.length === 0) {
      return {
        handled: true,
        intent: 'customer_balance',
        reply: `مشتری فعالی با نام «${keyword}» پیدا نشد.`,
      };
    }

    const storedUnit = await this.getStoredUnit();
    const lines: string[] = ['💰 **وضعیت حساب مشتری:**'];

    for (const c of customers) {
      const agg = await this.prisma.customerLedger.aggregate({
        where: { customerId: c.id },
        _sum: { amount: true },
      });
      const rawAmount = Number(agg._sum.amount ?? 0);
      const toman = convertMoney(rawAmount, storedUnit, 'TOMAN');
      const fullName = [c.firstName, c.lastName].filter(Boolean).join(' ');
      const stateLabel =
        toman > 0 ? 'بدهکار' : toman < 0 ? 'بستانکار' : 'تسویه';
      lines.push(
        `- **${fullName}**: ${toman === 0 ? '۰ تومان (تسویه)' : `${formatToman(toman)} (${stateLabel})`}`,
      );
    }

    return {
      handled: true,
      intent: 'customer_balance',
      reply: lines.join('\n'),
    };
  }

  private async handleCheques(norm: string): Promise<QuickAnswerResult> {
    const storedUnit = await this.getStoredUnit();
    const now = new Date();
    const onlyBounced = norm.includes('برگشتی') || norm.includes('واخواست');
    const inWeek = norm.includes('هفته');
    const inToday = norm.includes('امروز');

    const where: Prisma.ChequeWhereInput = onlyBounced
      ? { status: 'BOUNCED' }
      : {
          status: { in: ['IN_HAND', 'DEPOSITED'] },
          ...(inToday
            ? { dueDate: { gte: startOfDay(now), lte: endOfDay(now) } }
            : inWeek
              ? {
                  dueDate: {
                    gte: startOfDay(now),
                    lte: endOfDay(addDays(now, 7)),
                  },
                }
              : {}),
        };

    const cheques = await this.prisma.cheque.findMany({
      where,
      orderBy: { dueDate: 'asc' },
      take: 10,
      include: {
        counterpartyCustomer: { select: { firstName: true, lastName: true } },
      },
    });

    if (cheques.length === 0) {
      return {
        handled: true,
        intent: 'cheques_due',
        reply: onlyBounced
          ? 'چک برگشت‌خورده‌ای ثبت نشده است.'
          : 'چک فعالی در بازه درخواستی یافت نشد.',
      };
    }

    let sumToman = 0;
    const lines = cheques.map((ch) => {
      const toman = convertMoney(Number(ch.amount ?? 0), storedUnit, 'TOMAN');
      sumToman += toman;
      const party = ch.counterpartyCustomer
        ? [ch.counterpartyCustomer.firstName, ch.counterpartyCustomer.lastName]
            .filter(Boolean)
            .join(' ')
        : ch.holderName || 'نامشخص';
      return `- چک ${ch.number} | ${party} | **${formatToman(toman)}** | سررسید ${formatJalaliDate(ch.dueDate)} (${CHEQUE_STATUS_LABELS_FA[ch.status] ?? ch.status})`;
    });

    return {
      handled: true,
      intent: 'cheques_due',
      reply: [
        `🧾 **لیست چک‌ها (${cheques.length} فقره — جمع ${formatToman(sumToman)}):**`,
        ...lines,
      ].join('\n'),
    };
  }

  private async handleAppointments(
    norm: string,
    actor: StudioToolActor,
  ): Promise<QuickAnswerResult> {
    const now = new Date();
    const isTomorrow = norm.includes('فردا');
    const isWeek = norm.includes('هفته');
    const targetDay = isTomorrow ? addDays(now, 1) : now;
    const from = startOfDay(isWeek ? now : targetDay);
    const to = endOfDay(isWeek ? addDays(now, 7) : targetDay);

    // Optional hour check e.g. "ساعت 14" or "ساعت 3"
    const hourMatch = norm.match(/ساعت\s*(\d{1,2})/);
    let requestedHour: number | null = hourMatch ? Number(hourMatch[1]) : null;
    if (
      requestedHour !== null &&
      requestedHour >= 1 &&
      requestedHour <= 11 &&
      (norm.includes('بعدازظهر') || norm.includes('عصر') || norm.includes('شب'))
    ) {
      requestedHour += 12;
    }

    const isPrivileged =
      actor.role === Role.ADMIN || actor.role === Role.MANAGER;

    const appointments = await this.prisma.appointment.findMany({
      where: {
        status: { in: ['SCHEDULED', 'CONFIRMED'] },
        startTime: { gte: from, lte: to },
        ...(!isPrivileged || /(^|\s)(من|دارم)(\s|$)/.test(norm)
          ? { responsibleUserId: actor.userId }
          : {}),
      },
      orderBy: { startTime: 'asc' },
      take: 15,
      include: {
        customer: { select: { firstName: true, lastName: true } },
      },
    });

    const dayLabel = isWeek ? '۷ روز آینده' : isTomorrow ? 'فردا' : 'امروز';

    if (appointments.length === 0) {
      return {
        handled: true,
        intent: 'appointments',
        reply: `برای **${dayLabel}** قرار فعالی ثبت نشده است.`,
      };
    }

    if (requestedHour !== null) {
      const conflicts = appointments.filter((a) => {
        const startH = getTehranHour(a.startTime);
        const endH = getTehranHour(a.endTime);
        return (
          startH === requestedHour ||
          (requestedHour >= startH && requestedHour < endH)
        );
      });
      if (conflicts.length === 0) {
        return {
          handled: true,
          intent: 'appointments',
          reply: [
            `✅ ${dayLabel} حوالی ساعت ${requestedHour.toLocaleString('fa-IR')} قراری ثبت نشده است.`,
            `سایر قرارهای ${dayLabel}:`,
            ...appointments.map((a) => {
              const cust = a.customer
                ? ` (${[a.customer.firstName, a.customer.lastName].filter(Boolean).join(' ')})`
                : '';
              return `- ${formatTehranTime(a.startTime)} تا ${formatTehranTime(a.endTime)}: **${a.title}**${cust}`;
            }),
          ].join('\n'),
        };
      }

      return {
        handled: true,
        intent: 'appointments',
        reply: [
          `⏰ بله، ${dayLabel} حوالی ساعت ${requestedHour.toLocaleString('fa-IR')} قرار دارید:`,
          ...conflicts.map((a) => {
            const cust = a.customer
              ? ` (${[a.customer.firstName, a.customer.lastName].filter(Boolean).join(' ')})`
              : '';
            return `- ${formatTehranTime(a.startTime)} تا ${formatTehranTime(a.endTime)}: **${a.title}**${cust}${a.address ? ` — ${a.address}` : ''}`;
          }),
        ].join('\n'),
      };
    }

    return {
      handled: true,
      intent: 'appointments',
      reply: [
        `📅 **قرارهای ${dayLabel} (${appointments.length} مورد):**`,
        ...appointments.map((a) => {
          const cust = a.customer
            ? ` (${[a.customer.firstName, a.customer.lastName].filter(Boolean).join(' ')})`
            : '';
          const datePrefix = isWeek
            ? `${formatJalaliDate(a.startTime)} · `
            : '';
          return `- ${datePrefix}${formatTehranTime(a.startTime)} تا ${formatTehranTime(a.endTime)}: **${a.title}**${cust}`;
        }),
      ].join('\n'),
    };
  }

  private async handleOverdueOrders(): Promise<QuickAnswerResult> {
    const now = new Date();
    const orders = await this.prisma.productionOrder.findMany({
      where: {
        dueDate: { lt: startOfDay(now) },
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
      },
      orderBy: { dueDate: 'asc' },
      take: 10,
      include: {
        customer: { select: { firstName: true, lastName: true } },
        product: { select: { name: true } },
      },
    });

    if (orders.length === 0) {
      return {
        handled: true,
        intent: 'orders_overdue',
        reply: 'سفارش عقب‌افتاده‌ای وجود ندارد.',
      };
    }

    return {
      handled: true,
      intent: 'orders_overdue',
      reply: [
        `⚠️ **سفارش‌های عقب‌افتاده (${orders.length} مورد):**`,
        ...orders.map((o) => {
          const cust = o.customer
            ? [o.customer.firstName, o.customer.lastName]
                .filter(Boolean)
                .join(' ')
            : 'بدون مشتری';
          const stageLabel = o.intakeStage
            ? (INTAKE_STAGE_LABELS_FA[o.intakeStage] ?? o.intakeStage)
            : (ORDER_STATUS_LABELS_FA[o.status] ?? o.status);
          return `- **${o.code}** (${cust}) | ${o.product?.name ?? 'سفارش'} | ${stageLabel} | سررسید: ${o.dueDate ? formatJalaliDate(o.dueDate) : 'نامشخص'}`;
        }),
      ].join('\n'),
    };
  }

  private async handleOrdersDue(norm: string): Promise<QuickAnswerResult> {
    const now = new Date();
    const isTomorrow = norm.includes('فردا');
    const isWeek = norm.includes('هفته');
    const from = startOfDay(isTomorrow ? addDays(now, 1) : now);
    const to = endOfDay(
      isWeek ? addDays(now, 7) : isTomorrow ? addDays(now, 1) : now,
    );
    const label = isWeek ? 'این هفته' : isTomorrow ? 'فردا' : 'امروز';

    const orders = await this.prisma.productionOrder.findMany({
      where: {
        dueDate: { gte: from, lte: to },
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
      },
      orderBy: { dueDate: 'asc' },
      take: 10,
      include: {
        customer: { select: { firstName: true, lastName: true } },
        product: { select: { name: true } },
      },
    });

    if (orders.length === 0) {
      return {
        handled: true,
        intent: 'orders_due',
        reply: `برای ${label} سفارشی با سررسید تحویل ثبت نشده است.`,
      };
    }

    return {
      handled: true,
      intent: 'orders_due',
      reply: [
        `📦 **سفارش‌های سررسید ${label} (${orders.length} مورد):**`,
        ...orders.map((o) => {
          const cust = o.customer
            ? [o.customer.firstName, o.customer.lastName]
                .filter(Boolean)
                .join(' ')
            : 'بدون مشتری';
          const stageLabel = o.intakeStage
            ? (INTAKE_STAGE_LABELS_FA[o.intakeStage] ?? o.intakeStage)
            : (ORDER_STATUS_LABELS_FA[o.status] ?? o.status);
          return `- **${o.code}** (${cust}) | ${o.product?.name ?? 'سفارش'} | ${stageLabel}`;
        }),
      ].join('\n'),
    };
  }

  private async handleOrderStatus(norm: string): Promise<QuickAnswerResult> {
    const codeMatch =
      norm.match(/ord[- ]?(\d+)/i) ?? norm.match(/\b(\d{2,6})\b/);
    const keyword = this.extractSearchKeyword(norm);

    const where: Prisma.ProductionOrderWhereInput = codeMatch
      ? {
          OR: [
            {
              code: {
                contains: codeMatch[0].replace(/\s+/g, ''),
                mode: 'insensitive',
              },
            },
            { orderNumber: Number(codeMatch[1]) || -1 },
          ],
        }
      : keyword
        ? {
            OR: [
              { code: { contains: keyword, mode: 'insensitive' } },
              {
                customer: {
                  OR: [
                    { searchName: { contains: keyword, mode: 'insensitive' } },
                    { firstName: { contains: keyword, mode: 'insensitive' } },
                    { lastName: { contains: keyword, mode: 'insensitive' } },
                  ],
                },
              },
            ],
          }
        : {};

    if (Object.keys(where).length === 0) {
      return {
        handled: true,
        intent: 'order_status',
        reply:
          'لطفاً نام مشتری یا کد سفارش را بنویسید، مثلاً: «سفارش آقای رضایی به کجا رسیده؟»',
      };
    }

    const orders = await this.prisma.productionOrder.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 6,
      include: {
        customer: { select: { firstName: true, lastName: true } },
        product: { select: { name: true } },
      },
    });

    if (orders.length === 0) {
      return {
        handled: true,
        intent: 'order_status',
        reply: `سفارشی مطابق با «${keyword || codeMatch?.[0] || ''}» پیدا نشد.`,
      };
    }

    return {
      handled: true,
      intent: 'order_status',
      reply: [
        `📋 **وضعیت سفارش‌ها (${orders.length} مورد):**`,
        ...orders.map((o) => {
          const cust = o.customer
            ? [o.customer.firstName, o.customer.lastName]
                .filter(Boolean)
                .join(' ')
            : 'بدون مشتری';
          const statusLabel = ORDER_STATUS_LABELS_FA[o.status] ?? o.status;
          const stageLabel = o.intakeStage
            ? ` / مرحله: ${INTAKE_STAGE_LABELS_FA[o.intakeStage] ?? o.intakeStage}`
            : '';
          const progress =
            o.targetQuantity > 0
              ? ` | پیشرفت: ${o.completedQuantity}/${o.targetQuantity}`
              : '';
          const due = o.dueDate
            ? ` | تحویل: ${formatJalaliDate(o.dueDate)}`
            : '';
          return `- **${o.code}** (${cust}) — ${o.product?.name ?? 'سفارش'} | وضعیت: **${statusLabel}**${stageLabel}${progress}${due}`;
        }),
      ].join('\n'),
    };
  }

  private async handleInventoryStock(norm: string): Promise<QuickAnswerResult> {
    const keyword = this.extractSearchKeyword(norm);
    if (!keyword) {
      return {
        handled: true,
        intent: 'inventory_stock',
        reply:
          'لطفاً نام یا کد کالا را بنویسید، مثلاً: «موجودی ورق MDF سفید چقدره؟»',
      };
    }

    const terms = keyword.split(/\s+/).filter(Boolean);
    const products = await this.prisma.product.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        AND: terms.map((t) => ({
          OR: [
            { name: { contains: t, mode: 'insensitive' } },
            { sku: { contains: t, mode: 'insensitive' } },
            { color: { contains: t, mode: 'insensitive' } },
            { material: { contains: t, mode: 'insensitive' } },
          ],
        })),
      },
      take: 8,
      include: {
        inventories: { select: { quantity: true } },
      },
    });

    if (products.length === 0) {
      return {
        handled: true,
        intent: 'inventory_stock',
        reply: `کالای فعالی با عبارت «${keyword}» در انبار پیدا نشد.`,
      };
    }

    return {
      handled: true,
      intent: 'inventory_stock',
      reply: [
        `📦 **موجودی انبار برای «${keyword}»:**`,
        ...products.map((p) => {
          const total = p.inventories.reduce(
            (acc, row) => acc + row.quantity,
            0,
          );
          return `- **${p.name}** (${p.sku}): **${total.toLocaleString('fa-IR')} ${p.unit}**`;
        }),
      ].join('\n'),
    };
  }

  private async handleShortages(): Promise<QuickAnswerResult> {
    const shortages = await this.prisma.productShortage.findMany({
      where: { status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        customer: { select: { firstName: true, lastName: true } },
      },
    });

    if (shortages.length === 0) {
      return {
        handled: true,
        intent: 'shortages',
        reply: 'در حال حاضر هیچ کسری باز (OPEN) در انبار ثبت نشده است.',
      };
    }

    return {
      handled: true,
      intent: 'shortages',
      reply: [
        `🔻 **کسری‌های باز انبار (${shortages.length} مورد):**`,
        ...shortages.map((s) => {
          const cust = s.customer
            ? ` | مشتری: ${[s.customer.firstName, s.customer.lastName].filter(Boolean).join(' ')}`
            : '';
          return `- **${s.productName}** (${s.quantity.toLocaleString('fa-IR')} عدد)${cust}`;
        }),
      ].join('\n'),
    };
  }

  private async handleMyTasks(
    actor: StudioToolActor,
  ): Promise<QuickAnswerResult> {
    const tasks = await this.prisma.workTask.findMany({
      where: {
        status: { in: ['PENDING', 'IN_PROGRESS'] },
        OR: [
          { assignedToId: actor.userId },
          { assignees: { some: { userId: actor.userId } } },
        ],
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 10,
      select: {
        id: true,
        kind: true,
        priority: true,
        status: true,
        note: true,
        createdAt: true,
      },
    });

    if (tasks.length === 0) {
      return {
        handled: true,
        intent: 'my_tasks',
        reply: 'در حال حاضر کارِ بازی به نام شما ثبت نشده است.',
      };
    }

    return {
      handled: true,
      intent: 'my_tasks',
      reply: [
        `✅ **کارهای باز شما (${tasks.length} مورد):**`,
        ...tasks.map(
          (t) =>
            `- [${t.priority === 'URGENT' ? 'فوری' : 'عادی'}] ${t.kind === 'PICK' ? 'برداشت انبار' : 'چیدمان انبار'}${t.note ? `: ${t.note}` : ''}`,
        ),
      ].join('\n'),
    };
  }
}
