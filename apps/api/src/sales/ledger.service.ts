import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LedgerEntryType, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { normalizePersian } from '../engine/utils/persian-normalize';
import { creditLimitViolation } from './credit-limit';

/** چکی که تا این تعداد روز دیگر سررسید می‌شود، در اعلان‌ها می‌آید. */
const CHEQUE_ALERT_DAYS = 7;

/**
 * اعتبارِ آزادِ حساب — بستانکاری که در دفتر نشسته ولی روی هیچ فاکتورِ بازی
 * ننشسته.
 *
 * منبع‌ها: مرجوعیِ «کسر از حساب»، پیش‌پرداخت، ADJUSTMENT بستانکار. این پول
 * بدهیِ واقعی را کم کرده ولی در `SaleInvoice.dueAmount` دیده نمی‌شود؛ تا وقتی
 * جدا نشود، «معوقِ» محاسبه‌شده از فاکتورها از مانده‌ی واقعیِ دفتر بیشتر در
 * می‌آمد و صندوقدار را به شکّ می‌انداخت.
 *
 * فرمول از اتحادِ خودِ دفتر درمی‌آید: مانده = بدهیِ فاکتورهای باز − اعتبار،
 * پس اعتبار = بدهیِ فاکتورها − مانده (وقتی مثبت است).
 */
function accountCredit(ledgerBalance: number, openInvoiceDue: number): number {
  return Math.max(0, openInvoiceDue - ledgerBalance);
}

/**
 * اعتبار را روی سطل‌های سنی می‌نشاند — از کهنه‌ترین (معوق) به تازه‌ترین
 * (جاری)، همان قاعده‌ای که وصولی‌ها با آن تخصیص می‌خورند. بعد از این، جمعِ
 * سه سطل با مانده‌ی دفتر برابر است و هیچ عددی «ناشناخته» نمی‌ماند.
 */
function applyCreditToBuckets(
  buckets: { current: number; dueToday: number; overdue: number },
  credit: number,
) {
  let c = credit;
  const overdue = Math.max(0, buckets.overdue - c);
  c = Math.max(0, c - buckets.overdue);
  const dueToday = Math.max(0, buckets.dueToday - c);
  c = Math.max(0, c - buckets.dueToday);
  const current = Math.max(0, buckets.current - c);
  return { current, dueToday, overdue };
}

/** کلاینت تراکنشی یا خودِ prisma — تا نوشتن در دفتر همیشه داخل تراکنشِ صدازننده بماند. */
type Db = Prisma.TransactionClient | PrismaService;

export interface LedgerEntryInput {
  customerId: string;
  type: LedgerEntryType;
  /** مثبت = بدهی زیاد می‌شود، منفی = کم می‌شود. */
  amount: number;
  invoiceId?: string | null;
  receiptId?: string | null;
  returnId?: string | null;
  correctionId?: string | null;
  payoutId?: string | null;
  reversalId?: string | null;
  note?: string | null;
  userId?: string | null;
}

/**
 * دفتر حساب مشتری — تنها جایی که «مانده» محاسبه می‌شود.
 *
 * قاعده‌ی کل این کلاس یک جمله است: **مانده = SUM(amount)**. هیچ ستون مانده‌ای
 * نگه‌داری نمی‌شود که بشود از واقعیت جدا بیفتد. هر جای سیستم که عدد بدهی نشان
 * می‌دهد باید از همین‌جا بپرسد، وگرنه دوباره به «یک صفحه ۳۸۵ و صفحه‌ی دیگر
 * ۳۷۵» برمی‌گردیم.
 *
 * نوشتن همیشه با `tx` صدا زده می‌شود تا ردیف دفتر و رویدادی که ساخته‌اش
 * (فاکتور، رسید، ابطال) یا هر دو ثبت شوند یا هیچ‌کدام.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * ثبت یک رویداد در دفتر.
   *
   * مبلغ صفر عمداً رد می‌شود: ردیفی که مانده را عوض نمی‌کند فقط گردش حساب را
   * شلوغ می‌کند و خواندنش را برای مدیر سخت‌تر.
   */
  async record(db: Db, entry: LedgerEntryInput) {
    if (entry.amount === 0) return null;

    return db.customerLedger.create({
      data: {
        customerId: entry.customerId,
        type: entry.type,
        amount: entry.amount,
        invoiceId: entry.invoiceId ?? null,
        receiptId: entry.receiptId ?? null,
        returnId: entry.returnId ?? null,
        correctionId: entry.correctionId ?? null,
        payoutId: entry.payoutId ?? null,
        reversalId: entry.reversalId ?? null,
        note: entry.note ?? null,
        userId: entry.userId ?? null,
      },
    });
  }

  /** مانده‌ی مشتری به ریال. مثبت یعنی بدهکار است. */
  async balance(customerId: string, db: Db = this.prisma): Promise<number> {
    const agg = await db.customerLedger.aggregate({
      where: { customerId },
      _sum: { amount: true },
    });
    return agg._sum.amount ?? 0;
  }

  /**
   * ماندهٔ دفتریِ یک فاکتور: SUM تمام ردیف‌های دفترِ مشتری که با همین فاکتور
   * ساخته شده‌اند — فاکتور، مرجوعی‌های اعتباری، اصلاحیه‌ها و برگشتِ پرداخت‌ها.
   * برخلاف `total` که ارزشِ کالا را نشان می‌دهد، این عدد بدهیِ باقی‌ماندهٔ همین
   * فاکتور است و همیشه با ماندهٔ کلِ مشتری هم‌خوان؛ حقیقتِ نمایشِ «همین فاکتور»
   * در نوارِ پایینِ صندوق همین است.
   */
  async invoiceBalance(
    invoiceId: string,
    db: Db = this.prisma,
  ): Promise<number> {
    const agg = await db.customerLedger.aggregate({
      where: { invoiceId },
      _sum: { amount: true },
    });
    return agg._sum.amount ?? 0;
  }

  /**
   * همان عددی که مدیر باید در پنج ثانیه ببیند، به‌علاوه‌ی چک‌های وصول‌نشده.
   *
   * تفکیک جاری/سررسید/معوق از `SaleInvoice.dueDate` می‌آید نه از خود دفتر، چون
   * سررسید خاصیتِ فاکتور است نه خاصیتِ حرکتِ حساب. مانده‌ی کل اما همچنان از
   * دفتر می‌آید — این دو نباید قاطی شوند.
   *
   * اعتبارِ آزاد (مرجوعیِ «کسر از حساب»، پیش‌پرداخت) اول از سطل‌ها کم می‌شود
   * تا جمعِ سه سطل با مانده‌ی دفتر برابر بماند — وگرنه «معوقِ» نمایشی از
   * مانده‌ی واقعی بیشتر می‌شد و صندوقدار عددِ دوگانه می‌دید.
   */
  async summary(customerId: string) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

    const [totalDue, openInvoices, chequesInHand] = await Promise.all([
      this.balance(customerId),

      this.prisma.saleInvoice.findMany({
        where: {
          customerId,
          // فاکتورِ جاریِ حساب باز هم بدهی است — بدونِ این، مشتریِ دارای تب
          // مانده‌ی کل داشت ولی در هیچ سطلِ جاری/سررسید/معوق نمی‌آمد.
          status: { not: 'CANCELLED' },
          dueAmount: { gt: 0 },
        },
        select: { dueAmount: true, dueDate: true },
      }),

      /*
       * چکِ دریافت‌شده بدهی را همان لحظه کم کرده، ولی هنوز پول نشده. اگر جدا
       * نشان داده نشود، مدیر فکر می‌کند این مبلغ وصول شده — و اگر چک برگشت
       * بخورد غافلگیر می‌شود.
       */
      this.prisma.cheque.findMany({
        where: {
          status: 'IN_HAND',
          OR: [
            { receiptPayment: { receipt: { customerId } } },
            { payment: { invoice: { customerId } } },
          ],
        },
        select: { id: true },
      }),
    ]);

    let current = 0;
    let dueToday = 0;
    let overdue = 0;
    let openInvoiceDue = 0;

    for (const inv of openInvoices) {
      // فاکتور بدون سررسید هنوز مهلت‌دار حساب می‌شود، نه معوق — عددِ معوق
      // نباید به‌خاطر داده‌ی ناقص متورم شود.
      if (!inv.dueDate || inv.dueDate >= startOfTomorrow)
        current += inv.dueAmount;
      else if (inv.dueDate >= startOfToday) dueToday += inv.dueAmount;
      else overdue += inv.dueAmount;
      openInvoiceDue += inv.dueAmount;
    }

    const credit = accountCredit(totalDue, openInvoiceDue);
    ({ current, dueToday, overdue } = applyCreditToBuckets(
      { current, dueToday, overdue },
      credit,
    ));

    return {
      totalDue,
      current,
      dueToday,
      overdue,
      accountCredit: credit,
      chequesInHandCount: chequesInHand.length,
    };
  }

  /**
   * صورتحساب مشتری — گردشِ حساب با مانده‌ی متحرک، همترازِ الگوی کاردکس.
   *
   * دو قاعده‌ی صحت:
   *
   * ۱) مانده‌ی هر ردیف = SUM(amount) روی **کلِ** تاریخچه (window بدون فیلتر)، نه
   *    فقط بازه. اگر window را روی خودِ بازه ببندیم، مانده‌ی اول دوره صفر
   *    می‌افتد و «پایان دوره = مانده‌ی واقعی» دیگر برقرار نیست. فیلترِ تاریخ
   *    بیرونِ window اعمال می‌شود — صفحه‌بندی هم مانده را خراب نمی‌کند.
   *
   * ۲) openingBalance = جمعِ ردیف‌های قبل از startDate. چون window از ردیفِ صفرِ
   *    تاریخچه شروع می‌شود، خودِ opening داخلِ هر balance هست؛ جداگانه هم برای
   *    نوارِ خلاصه برمی‌گردد.
   */
  async statement(
    customerId: string,
    q: {
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const take = Math.min(Math.max(q.limit ?? 50, 1), 10_000);
    const page = Math.max(q.page ?? 1, 1);
    const skip = (page - 1) * take;
    const start = q.startDate ? new Date(q.startDate) : null;
    const end = q.endDate ? new Date(q.endDate) : null;

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        createdAt: Date;
        type: string;
        amount: number;
        note: string | null;
        invoiceId: string | null;
        receiptId: string | null;
        returnId: string | null;
        payoutId: string | null;
        userId: string | null;
        invoiceNumber: number | null;
        receiptNumber: number | null;
        payoutNumber: number | null;
        userName: string | null;
        balance: bigint;
      }[]
    >`
      WITH all_entries AS (
        SELECT l."id", l."createdAt", l."type", l."amount", l."note",
               l."invoiceId", l."receiptId", l."returnId", l."payoutId", l."userId",
               si."number"  AS "invoiceNumber",
               rc."number"  AS "receiptNumber",
               po."number"  AS "payoutNumber",
               u."fullName" AS "userName",
               SUM(l."amount") OVER (ORDER BY l."createdAt", l."id") AS "balance"
        FROM "CustomerLedger" l
        LEFT JOIN "SaleInvoice" si ON si."id"  = l."invoiceId"
        LEFT JOIN "Receipt"     rc ON rc."id"  = l."receiptId"
        LEFT JOIN "CustomerPayout" po ON po."id" = l."payoutId"
        LEFT JOIN "User"        u  ON u."id"   = l."userId"
        WHERE l."customerId" = ${customerId}
      )
      SELECT * FROM all_entries
      WHERE (${start}::timestamptz IS NULL OR "createdAt" >= ${start})
        AND (${end}::timestamptz   IS NULL OR "createdAt" <= ${end})
      ORDER BY "createdAt" ASC, "id" ASC
      OFFSET ${skip} LIMIT ${take}
    `;

    // مانده‌ی اول دوره — جمعِ ردیف‌های قبل از startDate (اگر بازه نداشتیم = ۰)
    const opening = start
      ? await this.prisma.$queryRaw<{ opening: bigint }[]>`
          SELECT COALESCE(SUM(l."amount"), 0)::bigint AS "opening"
          FROM "CustomerLedger" l
          WHERE l."customerId" = ${customerId} AND l."createdAt" < ${start}
        `
      : null;

    // جمع‌های بازه — بدهکار/بستانکار/خالص، همه در خودِ پستگرس.
    const [rangeAgg] = await this.prisma.$queryRaw<
      { totalDebit: bigint; totalCredit: bigint; net: bigint }[]
    >`
      SELECT
        COALESCE(SUM(CASE WHEN l."amount" > 0 THEN l."amount" ELSE 0 END), 0)::bigint AS "totalDebit",
        COALESCE(SUM(CASE WHEN l."amount" < 0 THEN -l."amount" ELSE 0 END), 0)::bigint AS "totalCredit",
        COALESCE(SUM(l."amount"), 0)::bigint AS "net"
      FROM "CustomerLedger" l
      WHERE l."customerId" = ${customerId}
        AND (${start}::timestamptz IS NULL OR l."createdAt" >= ${start})
        AND (${end}::timestamptz   IS NULL OR l."createdAt" <= ${end})
    `;

    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM "CustomerLedger" l
      WHERE l."customerId" = ${customerId}
        AND (${start}::timestamptz IS NULL OR l."createdAt" >= ${start})
        AND (${end}::timestamptz   IS NULL OR l."createdAt" <= ${end})
    `;

    const data = rows.map((r) => {
      const amount = Number(r.amount);
      return {
        id: r.id,
        type: r.type,
        amount,
        note: r.note,
        createdAt: r.createdAt,
        invoice: r.invoiceId
          ? { id: r.invoiceId, number: r.invoiceNumber }
          : null,
        receipt: r.receiptId
          ? { id: r.receiptId, number: r.receiptNumber }
          : null,
        payout: r.payoutId ? { id: r.payoutId, number: r.payoutNumber } : null,
        user: r.userId ? { id: r.userId, fullName: r.userName } : null,
        debit: amount > 0 ? amount : 0,
        credit: amount < 0 ? -amount : 0,
        balance: Number(r.balance),
      };
    });

    const openingBalance = opening ? Number(opening[0].opening) : 0;

    /*
     * پایان دوره: بدون بازه، همان مانده‌ی واقعیِ دفتر (ledger.balance) — تنها
     * منبعِ حقیقتِ مانده. با بازه، opening + خالصِ بازه که با همین حساب درست است.
     */
    const closingBalance =
      !start && !end
        ? await this.balance(customerId)
        : openingBalance + Number(rangeAgg.net);

    const total = Number(count);
    return {
      rows: {
        data,
        meta: {
          total,
          page,
          limit: take,
          lastPage: Math.max(1, Math.ceil(total / take)),
        },
      },
      summary: {
        openingBalance,
        totalDebit: Number(rangeAgg.totalDebit),
        totalCredit: Number(rangeAgg.totalCredit),
        closingBalance,
      },
    };
  }

  /**
   * همه‌ی مشتریانی که حساب باز دارند.
   *
   * یک کوئری برای سه مصرف‌کننده: دکمه‌ی «حساب باز» در صندوق، گزارش مطالبات، و
   * زنگ اعلان‌ها. اگر هرکدام فرمول خودش را داشتند، همان‌جا بود که سه صفحه سه
   * عدد متفاوت نشان می‌دادند.
   *
   * مانده از دفتر می‌آید (پس مانده‌ی اول دوره و برگشتی را می‌بیند) ولی تفکیک
   * سنی از سررسیدِ فاکتورهاست.
   */
  async debtors(
    params: {
      q?: string;
      onlyOverdue?: boolean;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const take = Math.min(Math.max(params.limit ?? 50, 1), 200);
    const skip = (Math.max(params.page ?? 1, 1) - 1) * take;

    const rows = await this.debtorRows(params);

    return {
      data: rows.slice(skip, skip + take),
      meta: {
        total: rows.length,
        page: Math.max(params.page ?? 1, 1),
        limit: take,
      },
    };
  }

  /**
   * ردیف‌های کاملِ بدهکاران — بدون صفحه‌بندی.
   *
   * جدا شد چون `receivablesSummary` و `alerts` قبلاً `debtors({ limit: 200 })`
   * صدا می‌زدند و روی `data`ی صفحه‌بندی‌شده جمع می‌بستند. یعنی از مشتریِ ۲۰۱ به
   * بعد، بدهی‌اش در جمعِ کلِ مطالبات و در شمارشِ معوق‌ها **اصلاً نمی‌آمد** —
   * عددِ سرصفحه بی‌سروصدا کمتر از واقعیت بود. جمع باید کلِ مجموعه را ببیند،
   * صفحه‌بندی فقط برای نمایش است.
   */
  private async debtorRows(
    params: {
      q?: string;
      onlyOverdue?: boolean;
    } = {},
  ) {
    // بدهکار = مانده‌ی مثبت در دفتر. جمع در خود پستگرس زده می‌شود.
    const groups = await this.prisma.customerLedger.groupBy({
      by: ['customerId'],
      _sum: { amount: true },
      having: { amount: { _sum: { gt: 0 } } },
    });

    const balances = new Map(
      groups.map((g) => [g.customerId, g._sum.amount ?? 0]),
    );
    if (balances.size === 0) return [];

    let rows = await this.balanceRows([...balances.keys()], balances, params.q);

    if (params.onlyOverdue) rows = rows.filter((r) => r.overdue > 0);

    // بدترین وضعیت اول: معوق، بعد سررسید امروز، بعد بزرگ‌ترین بدهی.
    rows.sort(
      (x, y) =>
        y.overdue - x.overdue ||
        y.dueToday - x.dueToday ||
        y.totalDue - x.totalDue,
    );

    return rows;
  }

  /**
   * ساختِ ردیف‌های فهرستِ حساب‌بازها از روی مانده‌های دفتر — مشترک میان
   * «بدهکاران» (گزارش مطالبات) و «حساب باز» صندوق که بدهکار و طلبکار را با هم
   * می‌خواهد. یک فرمول، تا دو صفحه دو عدد نشان ندهند.
   */
  private async balanceRows(
    ids: string[],
    balances: Map<string, number>,
    q?: string,
  ) {
    const customers = await this.prisma.customer.findMany({
      where: {
        id: { in: ids },
        isActive: true,
        ...(q?.trim() ? { searchName: { contains: normalizePersian(q) } } : {}),
      },
      include: { phones: { where: { isPrimary: true }, take: 1 } },
    });

    const openInvoices = await this.prisma.saleInvoice.findMany({
      where: {
        customerId: { in: ids },
        status: { not: 'CANCELLED' },
        dueAmount: { gt: 0 },
      },
      select: { customerId: true, dueAmount: true, dueDate: true },
    });

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

    type Aging = {
      current: number;
      dueToday: number;
      overdue: number;
      nextDueDate: Date | null;
      openInvoiceDue: number;
    };
    const aging = new Map<string, Aging>();

    for (const inv of openInvoices) {
      if (!inv.customerId) continue;
      const a = aging.get(inv.customerId) ?? {
        current: 0,
        dueToday: 0,
        overdue: 0,
        nextDueDate: null,
        openInvoiceDue: 0,
      };

      if (!inv.dueDate || inv.dueDate >= startOfTomorrow)
        a.current += inv.dueAmount;
      else if (inv.dueDate >= startOfToday) a.dueToday += inv.dueAmount;
      else a.overdue += inv.dueAmount;
      a.openInvoiceDue += inv.dueAmount;

      // نزدیک‌ترین سررسیدِ باز — همان چیزی که «چقدر وقت داریم» را جواب می‌دهد.
      if (inv.dueDate && (!a.nextDueDate || inv.dueDate < a.nextDueDate)) {
        a.nextDueDate = inv.dueDate;
      }

      aging.set(inv.customerId, a);
    }

    // چند فاکتورِ مانده‌دار هر مشتری دارد — همان «۲ نوبت» که صندوق نشان می‌دهد.
    const invoiceCounts = new Map<string, number>();
    for (const inv of openInvoices) {
      if (!inv.customerId) continue;
      invoiceCounts.set(
        inv.customerId,
        (invoiceCounts.get(inv.customerId) ?? 0) + 1,
      );
    }

    const rows = customers.map((c) => {
      const a = aging.get(c.id) ?? {
        current: 0,
        dueToday: 0,
        overdue: 0,
        nextDueDate: null,
        openInvoiceDue: 0,
      };
      const totalDue = balances.get(c.id) ?? 0;
      const credit = accountCredit(totalDue, a.openInvoiceDue);
      const buckets = applyCreditToBuckets(
        { current: a.current, dueToday: a.dueToday, overdue: a.overdue },
        credit,
      );
      return {
        id: c.id,
        fullName: [c.firstName, c.lastName].filter(Boolean).join(' '),
        phone: c.phones[0]?.phone ?? null,
        creditLimit: c.creditLimit,
        creditDays: c.creditDays,
        totalDue,
        available: c.creditLimit > 0 ? c.creditLimit - totalDue : null,
        invoiceCount: invoiceCounts.get(c.id) ?? 0,
        accountCredit: credit,
        current: buckets.current,
        dueToday: buckets.dueToday,
        overdue: buckets.overdue,
        nextDueDate: a.nextDueDate,
      };
    });

    return rows;
  }

  /**
   * همه‌ی مشتریانی که حسابِ غیرصفر دارند — بدهکار و طلبکار با هم.
   *
   * این همان فهرستی است که «حساب باز» صندوق باید ببیند: مشتریِ نسیه‌ای که
   * فاکتورش از مسیرِ معمول ثبت شده و به هیچ «حسابِ کلی» وصل نیست هم اینجا
   * می‌آید، و طلبکار (مانده‌ی منفی از مرجوعی/پرداخت) هم. مانده از خودِ دفتر
   * می‌آید — همان منبعِ حقیقتِ گزارش مطالبات.
   *
   * ترتیب: بدهکارها به بدیِ وضعیت (معوق → امروز → بزرگ‌ترین بدهی)، بعد
   * طلبکارها به بزرگیِ اعتبار.
   */
  async accountBalances(params: { q?: string } = {}) {
    const [debtGroups, creditGroups] = await Promise.all([
      this.prisma.customerLedger.groupBy({
        by: ['customerId'],
        _sum: { amount: true },
        having: { amount: { _sum: { gt: 0 } } },
      }),
      this.prisma.customerLedger.groupBy({
        by: ['customerId'],
        _sum: { amount: true },
        having: { amount: { _sum: { lt: 0 } } },
      }),
    ]);

    const balances = new Map<string, number>();
    for (const g of [...debtGroups, ...creditGroups]) {
      balances.set(g.customerId, g._sum.amount ?? 0);
    }
    if (balances.size === 0) return [];

    const rows = await this.balanceRows(
      [...balances.keys()],
      balances,
      params.q,
    );

    /*
     * اینجا فیلدِ مانده «balance» نامیده می‌شود، نه totalDue: در این فهرست
     * علامتِ عدد معنا دارد (مثبت بدهکار، منفی طلبکار) و «بدهی» فقط یک سمتِ
     * آن است.
     */
    const toRow = (r: (typeof rows)[number], kind: 'debtor' | 'creditor') => {
      const { totalDue, ...rest } = r;
      return { ...rest, balance: totalDue, kind };
    };

    // بدترین وضعیت اول: معوق، بعد سررسید امروز، بعد بزرگ‌ترین بدهی.
    const debtors = rows
      .filter((r) => r.totalDue > 0)
      .sort(
        (x, y) =>
          y.overdue - x.overdue ||
          y.dueToday - x.dueToday ||
          y.totalDue - x.totalDue,
      )
      .map((r) => toRow(r, 'debtor'));

    // طلبکارها: بزرگ‌ترین اعتبار اول.
    const creditors = rows
      .filter((r) => r.totalDue < 0)
      .sort((x, y) => Math.abs(y.totalDue) - Math.abs(x.totalDue))
      .map((r) => toRow(r, 'creditor'));

    return [...debtors, ...creditors];
  }

  /**
   * خلاصه‌ی مطالبات برای گزارش — همان چهار عددِ بالای صفحه.
   * روی **کلِ** بدهکاران جمع می‌بندد، نه صفحه‌ی اول.
   */
  async receivablesSummary() {
    const rows = await this.debtorRows();

    return rows.reduce(
      (acc, r) => ({
        customerCount: acc.customerCount + 1,
        totalDue: acc.totalDue + r.totalDue,
        current: acc.current + r.current,
        dueToday: acc.dueToday + r.dueToday,
        overdue: acc.overdue + r.overdue,
        accountCredit: acc.accountCredit + (r.accountCredit ?? 0),
      }),
      {
        customerCount: 0,
        totalDue: 0,
        current: 0,
        dueToday: 0,
        overdue: 0,
        accountCredit: 0,
      },
    );
  }

  /**
   * اعلان‌ها — چیزهایی که مدیر باید بداند بدون اینکه دنبالشان بگردد.
   *
   * عمداً کم و مشخص: هر اعلانی که کسی رویش عمل نمی‌کند، بقیه را هم بی‌اثر
   * می‌کند. فعلاً فقط پول: بدهیِ معوق و چکی که دارد سررسید می‌شود.
   */
  async alerts() {
    const soon = new Date();
    soon.setDate(soon.getDate() + CHEQUE_ALERT_DAYS);

    // کلِ معوق‌ها، نه صفحه‌ی اول — شمارش و مبلغِ اعلان نباید سقف داشته باشد.
    const [rows, chequesDueSoon] = await Promise.all([
      this.debtorRows({ onlyOverdue: true }),
      this.prisma.cheque.findMany({
        where: { status: 'IN_HAND', dueDate: { lte: soon } },
        select: { id: true, number: true, dueDate: true },
        orderBy: { dueDate: 'asc' },
        take: 20,
      }),
    ]);

    return {
      overdue: {
        customerCount: rows.length,
        amount: rows.reduce((s, r) => s + r.overdue, 0),
        top: rows.slice(0, 5).map((r) => ({
          id: r.id,
          fullName: r.fullName,
          amount: r.overdue,
        })),
      },
      cheques: {
        count: chequesDueSoon.length,
        withinDays: CHEQUE_ALERT_DAYS,
        items: chequesDueSoon,
      },
    };
  }

  /**
   * ثبت مانده‌ی اول دوره — بدهیِ مشتری از پیش از نرم‌افزار.
   *
   * بدون این، اعداد از روز اول غلط‌اند و کل سیستم بی‌اعتبار می‌شود. عمداً فقط
   * یک بار برای هر مشتری مجاز است: «اصلاح» مانده‌ی اول دوره کارِ ADJUSTMENT است
   * که رد باقی می‌گذارد، نه بازنویسیِ بی‌سروصدای یک عدد.
   */
  async setOpeningBalance(
    customerId: string,
    amount: number,
    userId?: string | null,
    note?: string | null,
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException({
        error: 'CUSTOMER_NOT_FOUND',
        message: 'مشتری پیدا نشد',
      });
    }

    const existing = await this.prisma.customerLedger.findFirst({
      where: { customerId, type: LedgerEntryType.OPENING },
      select: { id: true },
    });
    if (existing) {
      throw new BadRequestException({
        error: 'OPENING_BALANCE_EXISTS',
        message:
          'مانده‌ی اول دوره برای این مشتری قبلاً ثبت شده — برای اصلاح از «اصلاح حساب» استفاده کنید',
      });
    }

    return this.record(this.prisma, {
      customerId,
      type: LedgerEntryType.OPENING,
      amount,
      note: note ?? 'مانده‌ی اول دوره',
      userId,
    });
  }

  /**
   * اصلاح دستیِ حساب. دلیل اجباری است — ردیفی که دلیل ندارد، بعداً قابل دفاع نیست.
   */
  async adjust(
    customerId: string,
    amount: number,
    reason: string,
    userId?: string | null,
  ) {
    if (!reason?.trim()) {
      throw new BadRequestException({
        error: 'REASON_REQUIRED',
        message: 'برای اصلاح حساب، ذکر دلیل الزامی است',
      });
    }
    if (amount === 0) {
      throw new BadRequestException({
        error: 'AMOUNT_REQUIRED',
        message: 'مبلغ اصلاح نمی‌تواند صفر باشد',
      });
    }

    return this.record(this.prisma, {
      customerId,
      type: LedgerEntryType.ADJUSTMENT,
      amount,
      note: reason.trim(),
      userId,
    });
  }

  /**
   * بررسی سقف اعتبار پیش از ثبت نسیه/حساب باز (هم‌راستا با assertCreditLimit).
   *
   * عبور از سقف در ثبت نسیه توسط سرور رد می‌شود؛ این endpoint پیش‌نمایش
   * همان قاعده را در اختیار کلاینت می‌گذارد تا UI پیش از ارسال قفل و اطلاع‌رسانی کند.
   */
  async creditCheck(customerId: string, additionalDebt: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { creditLimit: true },
    });

    const limit = customer?.creditLimit ?? 0;
    const currentDebt = await this.balance(customerId);
    const projected = currentDebt + additionalDebt;

    const violation = creditLimitViolation(currentDebt, additionalDebt, limit);
    const exceeded = violation !== null;

    return {
      limit,
      currentDebt,
      projected,
      available: limit > 0 ? limit - currentDebt : null,
      exceeded,
      exceededBy: exceeded ? projected - limit : 0,
    };
  }
}
