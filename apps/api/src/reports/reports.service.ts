import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../sales/ledger.service';

/**
 * منطقه‌ی زمانی گزارش‌ها.
 *
 * تاریخ‌ها UTC ذخیره می‌شوند ولی «روز» برای کاربر یعنی روز تهران. هر تجمیع
 * روزانه‌ای باید از این استفاده کند، وگرنه فروشِ بامداد روی روز قبل می‌افتد.
 */
const REPORT_TZ = process.env.REPORT_TIMEZONE ?? 'Asia/Tehran';

export interface RangeQuery {
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface ProfitFilterQuery extends RangeQuery {
  minProfit?: number | string;
  maxProfit?: number | string;
  minMargin?: number | string;
  maxMargin?: number | string;
}

export interface DebtorsFilterQuery extends RangeQuery {
  minDebt?: number | string;
  overdueOnly?: boolean | string;
}

export interface LowStockFilterQuery extends RangeQuery {
  minShortage?: number | string;
  search?: string;
}

export interface SuspiciousPricesFilterQuery extends RangeQuery {
  minRatio?: number | string;
  maxRatio?: number | string;
}

function parseOptionalNum(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalBool(v: unknown): boolean {
  return v === true || v === 'true' || v === '1';
}

function range(q: RangeQuery) {
  // پیش‌فرض «امروز» — کاربر برای گزارش روزانه نباید تاریخ انتخاب کند.
  const end = q.endDate ? new Date(q.endDate) : new Date();
  const start = q.startDate
    ? new Date(q.startDate)
    : new Date(new Date().setHours(0, 0, 0, 0));
  return { start, end };
}

const EXPORT_LIMIT = 10_000;

function paging(q: RangeQuery, isExport = false) {
  const page = Math.max(1, Number(q.page) || 1);
  const maxLimit = isExport ? EXPORT_LIMIT : 200;
  const limit = Math.min(maxLimit, Math.max(1, Number(q.limit) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

function meta(total: number, page: number, limit: number) {
  return {
    total,
    page,
    limit,
    lastPage: Math.max(1, Math.ceil(total / limit)),
  };
}

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private ledger: LedgerService,
  ) {}

  /** فروش دوره‌ای — خلاصه + نمودار روزانه + فاکتورها. */
  async periodicSales(q: RangeQuery, isExport = false) {
    const { start, end } = range(q);
    const { page, limit, skip } = paging(q, isExport);

    /*
     * «فروش» یعنی هر فاکتورِ باطل‌نشده — چه نهایی، چه فاکتورِ جاریِ یک حساب باز.
     * جنس از انبار رفته و بدهی در دفتر نشسته؛ بسته‌نشدنِ تب وضعیتِ وصول است، نه
     * اینکه فروشی رخ نداده. با فیلترِ CONFIRMED، از وقتی هر فروشِ بدونِ پرداخت
     * روی تب می‌نشیند، کلِ فروشِ نسیه از این گزارش غیب می‌شد.
     */
    const where: Prisma.SaleInvoiceWhereInput = {
      status: { not: 'CANCELLED' },
      createdAt: { gte: start, lte: end },
    };

    const [agg, retAgg, total, invoices, chart] = await Promise.all([
      this.prisma.saleInvoice.aggregate({
        where,
        // financeCharge جدا جمع می‌شود تا معلوم باشد چه سهمی از فروش، بهای کالا
        // بوده و چه سهمی تفاوتِ فروشِ مدت‌دار. بدون این تفکیک، حاشیه‌ی قطعه با
        // درآمدِ مدت قاطی می‌شود و «سود» عددی می‌شود که نمی‌شود ازش تصمیم گرفت.
        // فروشِ ناخالص از روی subtotal - discount + financeCharge محاسبه می‌شود تا
        // مرجوعی اعتباری (که فقط ستون total را کم می‌کند) دوبار از فروش کم نشود.
        _sum: { subtotal: true, discount: true, financeCharge: true, total: true },
        _avg: { total: true },
        _count: true,
      }),
      // برگشت از فروشِ همین بازه — تا «فروشِ خالص» با واقعیت بخواند و عددِ
      // فروش با مرجوعی‌ها متورم نماند.
      this.prisma.saleReturn.aggregate({
        where: { createdAt: { gte: start, lte: end } },
        _sum: { refundAmount: true },
        _count: true,
      }),
      this.prisma.saleInvoice.count({ where }),
      this.prisma.saleInvoice.findMany({
        where,
        include: {
          customer: { select: { firstName: true, lastName: true } },
          user: { select: { fullName: true } },
          // فقط ردیف‌های فروش — وگرنه حرکت‌های RETURNِ ابطال/مرجوعی هم شمرده
          // می‌شوند و «تعداد اقلام» فاکتور بعد از هر برگشتی بزرگ‌تر می‌شود.
          _count: { select: { lines: { where: { action: 'SALE' } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      // تجمیع روزانه در خود دیتابیس — کشیدن همه‌ی ردیف‌ها به Node اشتباه است.
      //
      // مرز روز باید به وقت تهران باشد، نه UTC. تاریخ‌ها UTC ذخیره می‌شوند و
      // تهران +۳:۳۰ است؛ اگر مستقیم روی UTC گروه‌بندی کنیم، فروشِ بین نیمه‌شب
      // تا ۳:۳۰ بامداد روی ستون روز قبل می‌نشیند.
      this.prisma.$queryRaw<{ day: Date; amount: bigint; count: bigint }[]>`
        SELECT date_trunc('day', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${REPORT_TZ})
                 AS day,
               SUM("subtotal" - "discount" + "financeCharge")::bigint AS amount,
               COUNT(*)::bigint                                       AS count
        FROM "SaleInvoice"
        -- همان قاعده‌ی summary: باطل‌نشده = فروش. با CONFIRMED تنها، ستون‌های
        -- نمودار از جمعِ بالای صفحه کم‌تر می‌شدند و معلوم نبود چرا.
        WHERE "status" <> 'CANCELLED'
          AND "createdAt" BETWEEN ${start} AND ${end}
        GROUP BY 1
        ORDER BY 1
      `,
    ]);

    const hasGrossFields =
      (agg._sum as { subtotal?: number | null; discount?: number | null })
        ?.subtotal !== undefined ||
      (agg._sum as { subtotal?: number | null; discount?: number | null })
        ?.discount !== undefined;
    const totalAmount = hasGrossFields
      ? (((agg._sum as { subtotal?: number | null }).subtotal ?? 0) -
          ((agg._sum as { discount?: number | null }).discount ?? 0) +
          (agg._sum.financeCharge ?? 0))
      : (agg._sum.total ?? 0);
    const returnsAmount = retAgg._sum.refundAmount ?? 0;
    const averageInvoiceAmount =
      hasGrossFields && agg._count > 0
        ? Math.round(totalAmount / agg._count)
        : Math.round(agg._avg.total ?? 0);

    return {
      summary: {
        // فروشِ ناخالص (پیش از کسرِ مرجوعی اعتباری و نقدی).
        totalAmount,
        // برگشت از فروش در همین بازه.
        returnsAmount,
        returnCount: retAgg._count,
        // فروشِ خالص = ناخالص − مرجوعی.
        netAmount: totalAmount - returnsAmount,
        invoiceCount: agg._count,
        averageInvoiceAmount,
        /** سهمِ تفاوتِ فروشِ مدت‌دار (سودِ چک) از همین فروش. */
        financeCharge: agg._sum.financeCharge ?? 0,
        /** فروشِ خودِ کالا — بدونِ سودِ مدت. */
        goodsAmount: totalAmount - (agg._sum.financeCharge ?? 0),
      },
      // برچسب شمسی سمت کلاینت ساخته می‌شود؛ سرور تاریخ خام می‌دهد.
      chartData: chart.map((r) => ({
        date: r.day.toISOString(),
        amount: Number(r.amount),
        count: Number(r.count),
      })),
      invoices: {
        data: invoices.map((i) => ({
          id: i.id,
          number: i.number,
          createdAt: i.createdAt,
          customerName: i.customer
            ? [i.customer.firstName, i.customer.lastName]
                .filter(Boolean)
                .join(' ')
            : null,
          sellerName: i.user?.fullName ?? null,
          amount:
            (i as any).subtotal !== undefined && (i as any).discount !== undefined
              ? Number((i as any).subtotal) -
                Number((i as any).discount) +
                Number((i as any).financeCharge ?? 0)
              : i.total,
          itemCount: i._count.lines,
        })),
        meta: meta(total, page, limit),
      },
    };
  }

  /**
   * سود دوره‌ای.
   *
   * سود کل از `SaleInvoice.profit` می‌آید که در لحظه‌ی فروش ذخیره شده — نه
   * محاسبه‌ی دوباره با قیمت خرید امروز، که عدد را غلط می‌کند.
   *
   * تفکیک به‌ازای کالا ناچار از آخرین قیمت خرید استفاده می‌کند (لجر قیمت خرید
   * لحظه‌ی فروش را به‌ازای ردیف نگه نمی‌دارد)، پس تقریبی است. `costIsApproximate`
   * این را صریح اعلام می‌کند تا کسی عدد را قطعی نگیرد.
   */
  async periodicProfit(q: ProfitFilterQuery, isExport = false) {
    const { start, end } = range(q);
    const { page, limit, skip } = paging(q, isExport);
    const minProfit = parseOptionalNum(q.minProfit);
    const maxProfit = parseOptionalNum(q.maxProfit);
    const minMargin = parseOptionalNum(q.minMargin);
    const maxMargin = parseOptionalNum(q.maxMargin);
    const hasFilter =
      minProfit !== undefined ||
      maxProfit !== undefined ||
      minMargin !== undefined ||
      maxMargin !== undefined;

    const profitExpr = Prisma.sql`(SUM(l."quantity" * COALESCE(l."unitPrice",0) - COALESCE(l."lineDiscount",0)) - SUM(l."quantity" * COALESCE(pp."purchasePrice",0)))`;
    const revenueExpr = Prisma.sql`SUM(l."quantity" * COALESCE(l."unitPrice",0) - COALESCE(l."lineDiscount",0))`;
    const marginExpr = Prisma.sql`(CASE WHEN ${revenueExpr} > 0 THEN ((${profitExpr})::numeric / ${revenueExpr}) * 100 ELSE 0 END)`;

    const havingParts: Prisma.Sql[] = [];
    if (minProfit !== undefined) havingParts.push(Prisma.sql`${profitExpr} >= ${minProfit}`);
    if (maxProfit !== undefined) havingParts.push(Prisma.sql`${profitExpr} <= ${maxProfit}`);
    if (minMargin !== undefined) havingParts.push(Prisma.sql`${marginExpr} >= ${minMargin}`);
    if (maxMargin !== undefined) havingParts.push(Prisma.sql`${marginExpr} <= ${maxMargin}`);

    const havingClause = havingParts.length
      ? Prisma.sql`HAVING ${Prisma.join(havingParts, ' AND ')}`
      : Prisma.empty;

    const baseWhere: Prisma.SaleInvoiceWhereInput = {
      status: { not: 'CANCELLED' },
      createdAt: { gte: start, lte: end },
    };

    const [agg, costedAgg, retAgg] = await Promise.all([
      this.prisma.saleInvoice.aggregate({
        where: baseWhere,
        _sum: {
          subtotal: true,
          discount: true,
          total: true,
          profit: true,
          financeCharge: true,
        },
        _count: true,
      }),
      this.prisma.saleInvoice.aggregate({
        where: { ...baseWhere, profit: { not: null } },
        _sum: {
          subtotal: true,
          discount: true,
          total: true,
          profit: true,
          financeCharge: true,
        },
        _count: true,
      }),
      this.prisma.saleReturn.aggregate({
        where: { createdAt: { gte: start, lte: end } },
        _sum: { refundAmount: true },
        _count: true,
      }),
    ]);

    const rows = await this.prisma.$queryRaw<
      {
        productId: string;
        productName: string;
        sku: string;
        quantitySold: bigint;
        revenue: bigint;
        cost: bigint;
      }[]
    >`
      SELECT p."id"                                        AS "productId",
             p."name"                                      AS "productName",
             p."sku"                                       AS "sku",
             SUM(l."quantity")::bigint                     AS "quantitySold",
             SUM(l."quantity" * COALESCE(l."unitPrice",0) - COALESCE(l."lineDiscount",0))::bigint AS "revenue",
             SUM(l."quantity" * COALESCE(pp."purchasePrice",0))::bigint AS "cost"
      FROM "InventoryLog" l
      JOIN "SaleInvoice" si ON si."id" = l."invoiceId" AND si."status" <> 'CANCELLED'
      JOIN "Product" p ON p."id" = l."productId"
      LEFT JOIN LATERAL (
        SELECT "purchasePrice" FROM "ProductPrice"
        WHERE "productId" = p."id" AND "purchasePrice" IS NOT NULL
        ORDER BY "createdAt" DESC LIMIT 1
      ) pp ON TRUE
      WHERE l."action" = 'SALE'
        AND l."createdAt" BETWEEN ${start} AND ${end}
      GROUP BY p."id", p."name", p."sku"
      ${havingClause}
      ORDER BY (SUM(l."quantity" * COALESCE(l."unitPrice",0) - COALESCE(l."lineDiscount",0))
                - SUM(l."quantity" * COALESCE(pp."purchasePrice",0))) DESC
      OFFSET ${skip} LIMIT ${limit}
    `;

    const [{ count }] = hasFilter
      ? await this.prisma.$queryRaw<{ count: bigint }[]>`
          SELECT COUNT(*)::bigint AS count FROM (
            SELECT p."id"
            FROM "InventoryLog" l
            JOIN "SaleInvoice" si ON si."id" = l."invoiceId" AND si."status" <> 'CANCELLED'
            JOIN "Product" p ON p."id" = l."productId"
            LEFT JOIN LATERAL (
              SELECT "purchasePrice" FROM "ProductPrice"
              WHERE "productId" = p."id" AND "purchasePrice" IS NOT NULL
              ORDER BY "createdAt" DESC LIMIT 1
            ) pp ON TRUE
            WHERE l."action" = 'SALE'
              AND l."createdAt" BETWEEN ${start} AND ${end}
            GROUP BY p."id"
            ${havingClause}
          ) t
        `
      : await this.prisma.$queryRaw<{ count: bigint }[]>`
          SELECT COUNT(DISTINCT l."productId")::bigint AS count
          FROM "InventoryLog" l
          JOIN "SaleInvoice" si ON si."id" = l."invoiceId" AND si."status" <> 'CANCELLED'
          WHERE l."action" = 'SALE' AND l."createdAt" BETWEEN ${start} AND ${end}
        `;

    const hasGross =
      (agg._sum as { subtotal?: number | null })?.subtotal !== undefined &&
      (agg._sum as { discount?: number | null })?.discount !== undefined;
    const financeCharge = agg._sum.financeCharge ?? 0;
    const returnsAmount = retAgg._sum.refundAmount ?? 0;
    const grossGoodsRevenue = hasGross
      ? ((agg._sum as { subtotal?: number | null }).subtotal ?? 0) -
        ((agg._sum as { discount?: number | null }).discount ?? 0)
      : Math.max(0, (agg._sum.total ?? 0) - financeCharge);
    const totalRevenue = grossGoodsRevenue + financeCharge - returnsAmount;
    const goodsRevenue = Math.max(0, grossGoodsRevenue - returnsAmount);

    const hasCostedGross =
      (costedAgg._sum as { subtotal?: number | null })?.subtotal !== undefined &&
      (costedAgg._sum as { discount?: number | null })?.discount !== undefined;
    const costedGoodsRevenue = hasCostedGross
      ? ((costedAgg._sum as { subtotal?: number | null }).subtotal ?? 0) -
        ((costedAgg._sum as { discount?: number | null }).discount ?? 0)
      : Math.max(
          0,
          (costedAgg._sum.total ?? 0) - (costedAgg._sum.financeCharge ?? 0),
        );
    const grossProfit = costedAgg._sum.profit ?? agg._sum.profit ?? 0;
    const totalCost = Math.max(0, costedGoodsRevenue - grossProfit);
    const uncostedInvoiceCount = Math.max(
      0,
      (agg._count ?? 0) - (costedAgg._count ?? 0),
    );

    return {
      summary: {
        totalRevenue,
        /** فروشِ خالص کالا (با کسر مرجوعی). */
        goodsRevenue,
        /** فروشِ کالا در فاکتورهای دارای قیمت خرید معتبر (مخرج بهای تمام‌شده و حاشیه). */
        costedGoodsRevenue,
        returnsAmount,
        /** تفاوتِ فروشِ مدت‌دار؛ هزینه‌ی خرید ندارد، پس تماماً سود است. */
        financeCharge,
        totalCost,
        /** حاشیه‌ی کالا — محاسبه‌شده فقط روی فاکتورهای دارای قیمت خرید معتبر. */
        grossProfit,
        profitMarginPercent:
          costedGoodsRevenue > 0
            ? Number(((grossProfit / costedGoodsRevenue) * 100).toFixed(2))
            : 0,
        /** سودِ کل = حاشیه‌ی کالا + سودِ مدت. */
        totalProfit: grossProfit + financeCharge,
        uncostedInvoiceCount,
      },
      costIsApproximate: true,
      items: {
        data: rows.map((r) => {
          const revenue = Number(r.revenue);
          const cost = Number(r.cost);
          return {
            productId: r.productId,
            productName: r.productName,
            sku: r.sku,
            quantitySold: Number(r.quantitySold),
            totalRevenue: revenue,
            totalCost: cost,
            profit: revenue - cost,
            marginPercent:
              revenue > 0
                ? Number((((revenue - cost) / revenue) * 100).toFixed(1))
                : 0,
          };
        }),
        meta: meta(Number(count), page, limit),
      },
    };
  }

  /**
   * بدهکاران.
   *
   * ⚠️ «روزهای تأخیر» برگردانده نمی‌شود چون فاکتور تاریخ سررسید ندارد؛ ساختنش
   * یعنی عدد ساختگی. به‌جایش تاریخ آخرین فاکتور نسیه داده می‌شود.
   */
  /**
   * بدهکاران.
   *
   * محاسبه‌ی مستقلِ قبلی (جمعِ `SaleInvoice.dueAmount`) برداشته شد: مانده‌ی اول
   * دوره، برگشت از فروش و چک برگشتی را نمی‌دید، پس این گزارش از امروز با
   * صفحه‌ی مشتری اختلاف پیدا می‌کرد. حالا هر دو از یک فرمولِ دفتر می‌خورند.
   */
  async debtors(q: DebtorsFilterQuery, isExport = false) {
    const { page, limit, skip } = paging(q, isExport);
    const minDebt = parseOptionalNum(q.minDebt);
    const overdueOnly = parseOptionalBool(q.overdueOnly);
    const hasFilter = minDebt !== undefined || overdueOnly;

    const summaryPromise = this.ledger.receivablesSummary();
    let debtorRowsData: Awaited<ReturnType<LedgerService['debtors']>>['data'] =
      [];
    let totalDebtors = 0;

    if (hasFilter) {
      const allFiltered: typeof debtorRowsData = [];
      for (let p = 1; ; p++) {
        const chunk = await this.ledger.debtors({ page: p, limit: 200 });
        if (!chunk.data.length) break;
        for (const r of chunk.data) {
          if (minDebt !== undefined && r.totalDue < minDebt) continue;
          if (overdueOnly && !(r.overdue > 0)) continue;
          allFiltered.push(r);
        }
        if (p * 200 >= chunk.meta.total || allFiltered.length >= EXPORT_LIMIT) {
          break;
        }
      }
      totalDebtors = allFiltered.length;
      debtorRowsData = allFiltered.slice(skip, skip + limit);
    } else if (limit <= 200) {
      const rows = await this.ledger.debtors({ page, limit });
      debtorRowsData = rows.data;
      totalDebtors = rows.meta.total;
    } else {
      const targetEnd = Math.min(skip + limit, EXPORT_LIMIT);
      const startChunkPage = Math.floor(skip / 200) + 1;
      const offsetInFirst = skip % 200;
      for (let p = startChunkPage; ; p++) {
        const chunk = await this.ledger.debtors({ page: p, limit: 200 });
        totalDebtors = chunk.meta.total;
        if (!chunk.data.length) break;
        const slice =
          p === startChunkPage ? chunk.data.slice(offsetInFirst) : chunk.data;
        debtorRowsData.push(...slice);
        if (
          debtorRowsData.length >= limit ||
          p * 200 >= totalDebtors ||
          p * 200 >= targetEnd
        ) {
          break;
        }
      }
      debtorRowsData = debtorRowsData.slice(0, limit);
    }

    const summary = await summaryPromise;

    return {
      summary: {
        totalDebtors: summary.customerCount,
        totalCreditBalance: summary.totalDue,
        accountCredit: (summary as { accountCredit?: number }).accountCredit ?? 0,
        current: summary.current,
        dueToday: summary.dueToday,
        overdue: summary.overdue,
      },
      debtors: {
        data: debtorRowsData.map((r) => ({
          customerId: r.id,
          customerName: r.fullName,
          phone: r.phone,
          creditBalance: r.totalDue,
          current: r.current,
          dueToday: r.dueToday,
          overdue: r.overdue,
          nextDueDate: r.nextDueDate,
          creditLimit: r.creditLimit,
        })),
        meta: meta(totalDebtors, page, limit),
      },
    };
  }

  /** چک‌ها. فیلتر وضعیت و نوع چک (دریافتنی/پرداختنی) را اعمال و مبالغ را تفکیک می‌کند. */
  async cheques(
    q: RangeQuery & { status?: string; chequeType?: string },
    isExport = false,
  ) {
    const { page, limit, skip } = paging(q, isExport);

    const statusWhere: Prisma.ChequeWhereInput =
      q.status === 'CASHED'
        ? { status: 'CASHED' }
        : q.status === 'BOUNCED'
          ? { status: 'BOUNCED' }
          : { status: { in: ['IN_HAND', 'DEPOSITED'] } }; // سررسید پیش‌رو

    const where: Prisma.ChequeWhereInput = {
      ...statusWhere,
      ...(q.chequeType === 'RECEIVABLE' || q.chequeType === 'PAYABLE'
        ? { chequeType: q.chequeType }
        : {}),
    };

    const receivableWhere: Prisma.ChequeWhereInput = {
      ...statusWhere,
      chequeType: 'RECEIVABLE',
    };
    const payableWhere: Prisma.ChequeWhereInput = {
      ...statusWhere,
      chequeType: 'PAYABLE',
    };

    const [
      rows,
      total,
      fromPayments,
      fromReceiptPayments,
      fromManualCheques,
      recPayments,
      recReceiptPayments,
      recManual,
      payPayments,
      payReceiptPayments,
      payManual,
    ] = await Promise.all([
      this.prisma.cheque.findMany({
        where,
        include: {
          counterpartyCustomer: { select: { firstName: true, lastName: true } },
          counterpartySupplier: { select: { name: true } },
          // چک یا بابت فاکتور است یا بابت تسویه‌ی بدهی قبلی — هر دو باید
          // در این گزارش دیده شوند، وگرنه چک‌های تسویه نامرئی می‌مانند.
          payment: {
            select: {
              amount: true,
              invoice: {
                select: {
                  number: true,
                  customer: { select: { firstName: true, lastName: true } },
                },
              },
            },
          },
          receiptPayment: {
            select: {
              amount: true,
              receipt: {
                select: {
                  number: true,
                  customer: { select: { firstName: true, lastName: true } },
                },
              },
            },
          },
        },
        orderBy: { dueDate: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.cheque.count({ where }),
      this.prisma.payment.aggregate({
        where: { cheque: { is: where } },
        _sum: { amount: true },
      }),
      this.prisma.receiptPayment.aggregate({
        where: { cheque: { is: where } },
        _sum: { amount: true },
      }),
      this.prisma.cheque.aggregate({
        where: {
          AND: [where, { paymentId: null, receiptPaymentId: null }],
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: { cheque: { is: receivableWhere } },
        _sum: { amount: true },
      }),
      this.prisma.receiptPayment.aggregate({
        where: { cheque: { is: receivableWhere } },
        _sum: { amount: true },
      }),
      this.prisma.cheque.aggregate({
        where: {
          AND: [receivableWhere, { paymentId: null, receiptPaymentId: null }],
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: { cheque: { is: payableWhere } },
        _sum: { amount: true },
      }),
      this.prisma.receiptPayment.aggregate({
        where: { cheque: { is: payableWhere } },
        _sum: { amount: true },
      }),
      this.prisma.cheque.aggregate({
        where: {
          AND: [payableWhere, { paymentId: null, receiptPaymentId: null }],
        },
        _sum: { amount: true },
      }),
    ]);

    const fullName = (
      c?: { firstName: string; lastName: string | null } | null,
    ) => (c ? [c.firstName, c.lastName].filter(Boolean).join(' ') : null);

    const receivableAmount =
      q.chequeType === 'PAYABLE'
        ? 0
        : (recPayments?._sum?.amount ?? 0) +
          (recReceiptPayments?._sum?.amount ?? 0) +
          (recManual?._sum?.amount ?? 0);
    const payableAmount =
      q.chequeType === 'RECEIVABLE'
        ? 0
        : (payPayments?._sum?.amount ?? 0) +
          (payReceiptPayments?._sum?.amount ?? 0) +
          (payManual?._sum?.amount ?? 0);

    return {
      summary: {
        totalCount: total,
        totalAmount:
          (fromPayments._sum.amount ?? 0) +
          (fromReceiptPayments._sum.amount ?? 0) +
          (fromManualCheques._sum.amount ?? 0),
        receivableAmount,
        payableAmount,
      },
      cheques: {
        data: rows.map((c) => ({
          id: c.id,
          number: c.number,
          bankName: c.bankName,
          holderName:
            c.holderName ??
            fullName(c.payment?.invoice.customer) ??
            fullName(c.receiptPayment?.receipt.customer) ??
            fullName(c.counterpartyCustomer) ??
            c.counterpartySupplier?.name ??
            null,
          amount: c.payment?.amount ?? c.receiptPayment?.amount ?? c.amount ?? 0,
          dueDate: c.dueDate,
          status: c.status,
          chequeType: c.chequeType,
          targetAccountId: c.targetAccountId,
          /** منبع چک: فروش، تسویه‌ی بدهی یا ثبت دستی در خزانه. */
          source: c.payment
            ? 'INVOICE'
            : c.receiptPayment
              ? 'RECEIPT'
              : 'TREASURY',
          invoiceNumber: c.payment?.invoice.number ?? null,
          receiptNumber: c.receiptPayment?.receipt.number ?? null,
        })),
        meta: meta(total, page, limit),
      },
    };
  }

  /** پرفروش‌ها و راکدها. */
  async productPerformance(
    q: RangeQuery & { type?: string },
    isExport = false,
  ) {
    const { start, end } = range(q);
    const { page, limit, skip } = paging(q, isExport);

    if (q.type === 'STAGNANT') {
      // کالاهایی که موجودی دارند ولی در این بازه هیچ فروشِ غیرباطل‌شده‌ای نداشته‌اند.
      const rows = await this.prisma.$queryRaw<
        {
          productId: string;
          productName: string;
          sku: string;
          stock: bigint;
          lastSoldAt: Date | null;
        }[]
      >`
        SELECT p."id" AS "productId", p."name" AS "productName", p."sku",
               SUM(i."quantity")::bigint AS "stock",
               (SELECT MAX(l2."createdAt")
                  FROM "InventoryLog" l2
                  LEFT JOIN "SaleInvoice" si2 ON si2."id" = l2."invoiceId"
                 WHERE l2."productId" = p."id"
                   AND l2."action" = 'SALE'
                   AND (l2."invoiceId" IS NULL OR si2."status" <> 'CANCELLED')
               ) AS "lastSoldAt"
        FROM "Product" p
        JOIN "Inventory" i ON i."productId" = p."id"
        WHERE p."deletedAt" IS NULL
        GROUP BY p."id", p."name", p."sku"
        HAVING SUM(i."quantity") > 0
           AND NOT EXISTS (
             SELECT 1
               FROM "InventoryLog" l
               LEFT JOIN "SaleInvoice" si ON si."id" = l."invoiceId"
              WHERE l."productId" = p."id"
                AND l."action" = 'SALE'
                AND (l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')
                AND l."createdAt" BETWEEN ${start} AND ${end}
           )
        ORDER BY SUM(i."quantity") DESC
        OFFSET ${skip} LIMIT ${limit}
      `;

      // شمارشِ کل، جدا از صفحه. قبلاً `rows.length` بود — یعنی تعدادِ همین صفحه،
      // پس lastPage همیشه ۱ می‌شد و صفحه‌ی دوم از UI قابل رفتن نبود.
      const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count FROM (
          SELECT p."id"
          FROM "Product" p
          JOIN "Inventory" i ON i."productId" = p."id"
          WHERE p."deletedAt" IS NULL
          GROUP BY p."id"
          HAVING SUM(i."quantity") > 0
             AND NOT EXISTS (
               SELECT 1
                 FROM "InventoryLog" l
                 LEFT JOIN "SaleInvoice" si ON si."id" = l."invoiceId"
                WHERE l."productId" = p."id"
                  AND l."action" = 'SALE'
                  AND (l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')
                  AND l."createdAt" BETWEEN ${start} AND ${end}
             )
        ) t
      `;

      return {
        products: {
          data: rows.map((r) => ({
            productId: r.productId,
            productName: r.productName,
            sku: r.sku,
            currentStock: Number(r.stock),
            quantitySold: 0,
            totalSalesAmount: 0,
            lastSoldAt: r.lastSoldAt,
          })),
          meta: meta(Number(count), page, limit),
        },
      };
    }

    const rows = await this.prisma.$queryRaw<
      {
        productId: string;
        productName: string;
        sku: string;
        sold: bigint;
        amount: bigint;
        stock: bigint;
        lastSoldAt: Date;
      }[]
    >`
      SELECT p."id" AS "productId", p."name" AS "productName", p."sku",
             SUM(l."quantity")::bigint AS "sold",
             SUM(l."quantity" * COALESCE(l."unitPrice",0) - COALESCE(l."lineDiscount",0))::bigint AS "amount",
             COALESCE((SELECT SUM(i."quantity") FROM "Inventory" i
                        WHERE i."productId" = p."id"),0)::bigint AS "stock",
             MAX(l."createdAt") AS "lastSoldAt"
      FROM "InventoryLog" l
      JOIN "Product" p ON p."id" = l."productId"
      LEFT JOIN "SaleInvoice" si ON si."id" = l."invoiceId"
      WHERE l."action" = 'SALE'
        AND (l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')
        AND l."createdAt" BETWEEN ${start} AND ${end}
      GROUP BY p."id", p."name", p."sku"
      ORDER BY SUM(l."quantity") DESC
      OFFSET ${skip} LIMIT ${limit}
    `;

    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(DISTINCT l."productId")::bigint AS count
      FROM "InventoryLog" l
      LEFT JOIN "SaleInvoice" si ON si."id" = l."invoiceId"
      WHERE l."action" = 'SALE'
        AND (l."invoiceId" IS NULL OR si."status" <> 'CANCELLED')
        AND l."createdAt" BETWEEN ${start} AND ${end}
    `;

    return {
      products: {
        data: rows.map((r) => ({
          productId: r.productId,
          productName: r.productName,
          sku: r.sku,
          currentStock: Number(r.stock),
          quantitySold: Number(r.sold),
          totalSalesAmount: Number(r.amount),
          lastSoldAt: r.lastSoldAt,
        })),
        meta: meta(Number(count), page, limit),
      },
    };
  }

  /** موجودی زیر حد — بر اساس Product.minStock (فیلد واقعی مدل). */
  async lowStock(q: LowStockFilterQuery, isExport = false) {
    const { page, limit, skip } = paging(q, isExport);
    const minShortage = parseOptionalNum(q.minShortage);
    const searchTrimmed = q.search?.trim();
    const searchFilter = searchTrimmed
      ? Prisma.sql`AND (p."name" ILIKE ${`%${searchTrimmed}%`} OR p."sku" ILIKE ${`%${searchTrimmed}%`})`
      : Prisma.empty;
    const shortageFilter =
      minShortage !== undefined
        ? Prisma.sql`AND (p."minStock" - COALESCE(SUM(i."quantity"),0)) >= ${minShortage}`
        : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      {
        productId: string;
        productName: string;
        sku: string;
        stock: bigint;
        minStock: number;
      }[]
    >`
      SELECT p."id" AS "productId", p."name" AS "productName", p."sku",
             COALESCE(SUM(i."quantity"),0)::bigint AS "stock",
             p."minStock"
      FROM "Product" p
      LEFT JOIN "Inventory" i ON i."productId" = p."id"
      WHERE p."deletedAt" IS NULL AND p."isActive" = true AND p."minStock" > 0
        ${searchFilter}
      GROUP BY p."id", p."name", p."sku", p."minStock"
      HAVING COALESCE(SUM(i."quantity"),0) < p."minStock"
        ${shortageFilter}
      ORDER BY (COALESCE(SUM(i."quantity"),0) - p."minStock") ASC
      OFFSET ${skip} LIMIT ${limit}
    `;

    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM (
        SELECT p."id" FROM "Product" p
        LEFT JOIN "Inventory" i ON i."productId" = p."id"
        WHERE p."deletedAt" IS NULL AND p."isActive" = true AND p."minStock" > 0
          ${searchFilter}
        GROUP BY p."id", p."minStock"
        HAVING COALESCE(SUM(i."quantity"),0) < p."minStock"
          ${shortageFilter}
      ) t
    `;

    return {
      summary: { totalLowStockItems: Number(count) },
      items: {
        data: rows.map((r) => ({
          productId: r.productId,
          productName: r.productName,
          sku: r.sku,
          currentStock: Number(r.stock),
          minStock: r.minStock,
          shortage: r.minStock - Number(r.stock),
        })),
        meta: meta(Number(count), page, limit),
      },
    };
  }

  /**
   * قیمت‌های مشکوک — کالاهایی که قیمتِ خریدشان از قیمتِ فروششان بیشتر است.
   *
   * گاردِ ثبتِ فاکتور فقط جلوی خرابیِ **آینده** را می‌گیرد. این گزارش برای
   * خرابیِ **موجود** است: در `schema.prisma` ثبت شده که در کاتالوگِ
   * ایمپورت‌شده بعضی ردیف‌ها قیمتِ خریدشان از فروش بیشتر است — احتمالاً تومان
   * به‌جای ریال. تا وقتی آن‌ها پاک نشوند، گزارشِ سود روی آن کالاها بی‌معنا است.
   *
   * ترتیب بر اساس نسبت است نه مبلغ: نسبتِ ~۱۰ امضای اشتباهِ واحد پول است و
   * باید اولِ فهرست باشد، حتی اگر کالای ارزانی باشد.
   */
  async suspiciousPrices(q: SuspiciousPricesFilterQuery, isExport = false) {
    const { page, limit, skip } = paging(q, isExport);
    const minRatio = parseOptionalNum(q.minRatio);
    const maxRatio = parseOptionalNum(q.maxRatio);
    const ratioFilter = Prisma.sql`
      ${minRatio !== undefined ? Prisma.sql`AND (l."purchasePrice"::numeric / l."salePrice") >= ${minRatio}` : Prisma.empty}
      ${maxRatio !== undefined ? Prisma.sql`AND (l."purchasePrice"::numeric / l."salePrice") <= ${maxRatio}` : Prisma.empty}
    `;

    // آخرین ردیفِ قیمتِ هر کالا؛ `ProductPrice` تاریخچه‌ای است و ردیف‌های
    // قدیمی نباید کالا را مشکوک نشان دهند.
    const rows = await this.prisma.$queryRaw<
      {
        productId: string;
        productName: string;
        sku: string;
        purchasePrice: number;
        salePrice: number;
      }[]
    >`
      WITH latest AS (
        SELECT DISTINCT ON (pp."productId")
               pp."productId", pp."purchasePrice", pp."salePrice"
        FROM "ProductPrice" pp
        ORDER BY pp."productId", pp."createdAt" DESC
      )
      SELECT p."id" AS "productId", p."name" AS "productName", p."sku",
             l."purchasePrice", l."salePrice"
      FROM latest l
      JOIN "Product" p ON p."id" = l."productId"
      WHERE p."deletedAt" IS NULL
        AND l."purchasePrice" > 0
        AND l."salePrice" > 0
        AND l."purchasePrice" > l."salePrice"
        ${ratioFilter}
      ORDER BY (l."purchasePrice"::numeric / l."salePrice") DESC
      OFFSET ${skip} LIMIT ${limit}
    `;

    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      WITH latest AS (
        SELECT DISTINCT ON (pp."productId")
               pp."productId", pp."purchasePrice", pp."salePrice"
        FROM "ProductPrice" pp
        ORDER BY pp."productId", pp."createdAt" DESC
      )
      SELECT COUNT(*)::bigint AS count
      FROM latest l
      JOIN "Product" p ON p."id" = l."productId"
      WHERE p."deletedAt" IS NULL
        AND l."purchasePrice" > 0
        AND l."salePrice" > 0
        AND l."purchasePrice" > l."salePrice"
        ${ratioFilter}
    `;

    return {
      summary: { totalSuspicious: Number(count) },
      items: {
        data: rows.map((r) => ({
          productId: r.productId,
          productName: r.productName,
          sku: r.sku,
          purchasePrice: r.purchasePrice,
          salePrice: r.salePrice,
          /** چند برابرِ قیمتِ فروش است — گردشده به دو رقم. */
          ratio: Math.round((r.purchasePrice / r.salePrice) * 100) / 100,
        })),
        meta: meta(Number(count), page, limit),
      },
    };
  }

  /**
   * عملکرد فروشنده.
   *
   * مرجوعی به فروشنده‌ی **فاکتور اصلی** نسبت داده می‌شود، نه به کسی که سندِ
   * مرجوعی را زده — چون معیارِ عملکرد این است که فروشِ خودِ او چقدر برگشت خورده.
   */
  async sellerPerformance(q: RangeQuery, isExport = false) {
    const { start, end } = range(q);
    const { page, limit, skip } = paging(q, isExport);

    const rows = await this.prisma.$queryRaw<
      {
        sellerId: string;
        sellerName: string;
        invoices: bigint;
        amount: bigint;
        profit: bigint;
        cancelled: bigint;
        returnsAmount: bigint;
        returnsCount: bigint;
      }[]
    >`
      WITH sales_agg AS (
        SELECT si."userId",
               COUNT(*) FILTER (WHERE si."status" <> 'CANCELLED')::bigint AS "invoices",
               COALESCE(SUM(si."subtotal" - si."discount" + si."financeCharge") FILTER (WHERE si."status" <> 'CANCELLED'), 0)::bigint AS "amount",
               COALESCE(SUM(si."profit") FILTER (WHERE si."status" <> 'CANCELLED'), 0)::bigint AS "profit",
               COUNT(*) FILTER (WHERE si."status" = 'CANCELLED')::bigint AS "cancelled"
        FROM "SaleInvoice" si
        WHERE si."userId" IS NOT NULL
          AND si."createdAt" BETWEEN ${start} AND ${end}
        GROUP BY si."userId"
      ),
      returns_agg AS (
        SELECT si2."userId",
               COALESCE(SUM(sr."refundAmount"), 0)::bigint AS "returnsAmount",
               COUNT(*)::bigint AS "returnsCount"
        FROM "SaleReturn" sr
        JOIN "SaleInvoice" si2 ON si2."id" = sr."invoiceId"
        WHERE si2."userId" IS NOT NULL
          AND sr."createdAt" BETWEEN ${start} AND ${end}
        GROUP BY si2."userId"
      ),
      active_sellers AS (
        SELECT "userId" FROM sales_agg
        UNION
        SELECT "userId" FROM returns_agg
      )
      SELECT u."id" AS "sellerId",
             u."fullName" AS "sellerName",
             COALESCE(s."invoices", 0)::bigint AS "invoices",
             COALESCE(s."amount", 0)::bigint AS "amount",
             COALESCE(s."profit", 0)::bigint AS "profit",
             COALESCE(s."cancelled", 0)::bigint AS "cancelled",
             COALESCE(r."returnsAmount", 0)::bigint AS "returnsAmount",
             COALESCE(r."returnsCount", 0)::bigint AS "returnsCount"
      FROM active_sellers a
      JOIN "User" u ON u."id" = a."userId"
      LEFT JOIN sales_agg s ON s."userId" = a."userId"
      LEFT JOIN returns_agg r ON r."userId" = a."userId"
      ORDER BY (COALESCE(s."amount", 0) - COALESCE(r."returnsAmount", 0)) DESC,
               COALESCE(s."amount", 0) DESC
      OFFSET ${skip} LIMIT ${limit}
    `;

    // شمارشِ کلِ فروشنده‌های این بازه (هم دارای فروش و هم دارای مرجوعی).
    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      WITH sales_agg AS (
        SELECT DISTINCT si."userId"
        FROM "SaleInvoice" si
        WHERE si."userId" IS NOT NULL
          AND si."createdAt" BETWEEN ${start} AND ${end}
      ),
      returns_agg AS (
        SELECT DISTINCT si2."userId"
        FROM "SaleReturn" sr
        JOIN "SaleInvoice" si2 ON si2."id" = sr."invoiceId"
        WHERE si2."userId" IS NOT NULL
          AND sr."createdAt" BETWEEN ${start} AND ${end}
      )
      SELECT COUNT(*)::bigint AS count FROM (
        SELECT "userId" FROM sales_agg
        UNION
        SELECT "userId" FROM returns_agg
      ) u
    `;

    return {
      sellers: {
        data: rows.map((r) => {
          const invoices = Number(r.invoices);
          const amount = Number(r.amount);
          const returnsAmount = Number(r.returnsAmount);
          return {
            sellerId: r.sellerId,
            sellerName: r.sellerName,
            totalInvoices: invoices,
            totalSalesAmount: amount,
            netSalesAmount: amount - returnsAmount,
            totalProfit: Number(r.profit),
            averageInvoiceAmount:
              invoices > 0 ? Math.round(amount / invoices) : 0,
            cancelledInvoicesCount: Number(r.cancelled),
            returnsAmount,
            returnsCount: Number(r.returnsCount),
          };
        }),
        meta: meta(Number(count), page, limit),
      },
    };
  }

  /**
   * سهم هر دسته‌ی مشتری از فروش.
   *
   * مشتریِ بی‌دسته در سطل «بدون دسته» می‌افتد تا سهم‌ها با هم روی ۱۰۰٪ بسته
   * شوند — ناپیدا کردن آن یعنی مدیر فکر کند داده گم شده.
   */
  async salesByCategory(q: RangeQuery) {
    const { start, end } = range(q);

    const rows = await this.prisma.$queryRaw<
      {
        categoryId: string | null;
        categoryName: string | null;
        color: string | null;
        amount: bigint;
        profit: bigint;
        invoiceCount: bigint;
      }[]
    >`
      SELECT cc."id"   AS "categoryId",
             cc."name" AS "categoryName",
             cc."color" AS "color",
             COALESCE(SUM(si."subtotal" - si."discount" + si."financeCharge"), 0)::bigint AS "amount",
             COALESCE(SUM(si."profit"), 0)::bigint AS "profit",
             COUNT(*)::bigint                        AS "invoiceCount"
      FROM "SaleInvoice" si
      LEFT JOIN "Customer" c ON c."id" = si."customerId"
      LEFT JOIN "CustomerCategory" cc ON cc."id" = c."categoryId"
      WHERE si."status" <> 'CANCELLED'
        AND si."createdAt" BETWEEN ${start} AND ${end}
      GROUP BY cc."id", cc."name", cc."color"
      ORDER BY 4 DESC
    `;

    const totalSales = rows.reduce((a, r) => a + Number(r.amount), 0);

    const categories = rows.map((r) => {
      const amount = Number(r.amount);
      const invoiceCount = Number(r.invoiceCount);
      return {
        categoryId: r.categoryId,
        categoryName: r.categoryName ?? 'بدون دسته',
        color: r.color ?? '#94a3b8',
        totalAmount: amount,
        totalProfit: Number(r.profit),
        invoiceCount,
        sharePercent:
          totalSales > 0 ? Number(((amount / totalSales) * 100).toFixed(1)) : 0,
        averageInvoiceAmount:
          invoiceCount > 0 ? Math.round(amount / invoiceCount) : 0,
      };
    });

    const categorized = categories.filter((c) => c.categoryId !== null);
    const uncategorized = categories.find((c) => c.categoryId === null);

    return {
      summary: {
        totalSales,
        categorizedSales: categorized.reduce((a, c) => a + c.totalAmount, 0),
        uncategorizedSales: uncategorized?.totalAmount ?? 0,
        categoryCount: categorized.length,
        topCategory: categories[0]
          ? {
              name: categories[0].categoryName,
              amount: categories[0].totalAmount,
            }
          : null,
      },
      categories,
    };
  }
}
