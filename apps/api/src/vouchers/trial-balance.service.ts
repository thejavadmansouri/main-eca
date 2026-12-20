import { Injectable, NotFoundException } from '@nestjs/common';
import { FixedAccount, Prisma, VoucherSourceType } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { ACCOUNT_MAPPING, CHART_OF_ACCOUNTS } from './chart-of-accounts';
import { ACCOUNT_LABELS, SOURCE_LABELS } from './labels';
import { parsePaginationParams, parseVoucherDateRange } from './voucher-query.util';

export interface TrialBalanceItem {
  code: string;
  name: string;
  level: 'GROUP' | 'KOL' | 'MOEIN' | 'DETAIL';
  fixedAccount?: FixedAccount;
  parentCode?: string;
  // 4-Column Fields (گردش و مانده نهایی)
  debitTurn: number;
  creditTurn: number;
  debitBalance: number;
  creditBalance: number;
  // 8-Column Detailed Fields (ابتدای دوره، طی دوره، گردش کل، مانده پایان دوره)
  openingDebitBalance: number;
  openingCreditBalance: number;
  periodDebit: number;
  periodCredit: number;
  cumulativeDebit: number;
  cumulativeCredit: number;
  closingDebitBalance: number;
  closingCreditBalance: number;
}

export interface CustomerDetailItem {
  customerId: string;
  customerName: string;
  customerPhone?: string | null;
  debitTurn: number;
  creditTurn: number;
  debitBalance: number;
  creditBalance: number;
  openingDebitBalance: number;
  openingCreditBalance: number;
  periodDebit: number;
  periodCredit: number;
  cumulativeDebit: number;
  cumulativeCredit: number;
  closingDebitBalance: number;
  closingCreditBalance: number;
}

export interface TrialBalanceReport {
  generatedAt: Date;
  dateRange: {
    from: string | null;
    to: string | null;
  };
  isBalanced: boolean;
  totals: {
    // 4 ستونی
    totalDebitTurn: number;
    totalCreditTurn: number;
    totalDebitBalance: number;
    totalCreditBalance: number;
    // 8 ستونی
    totalOpeningDebitBalance: number;
    totalOpeningCreditBalance: number;
    totalPeriodDebit: number;
    totalPeriodCredit: number;
    totalCumulativeDebit: number;
    totalCumulativeCredit: number;
    totalClosingDebitBalance: number;
    totalClosingCreditBalance: number;
  };
  groups: TrialBalanceItem[];
  kols: TrialBalanceItem[];
  moeins: TrialBalanceItem[];
  customerDetails?: CustomerDetailItem[];
}

export interface GeneralLedgerEntry {
  lineId: string;
  voucherId: string;
  voucherNumber: number;
  date: Date;
  sourceType: VoucherSourceType;
  sourceLabel: string;
  sourceId: string;
  invoiceId: string | null;
  sourceAvailable?: boolean;
  note: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
  counterparty: {
    kind: 'CUSTOMER' | 'SUPPLIER';
    id: string;
    name: string;
  } | null;
}

export interface GeneralLedgerReport {
  account: FixedAccount;
  accountInfo: {
    code: string;
    name: string;
    kolCode: string;
    kolName: string;
    groupCode: string;
    groupName: string;
    nature: string;
  };
  filter: {
    from: string | null;
    to: string | null;
    customerId?: string;
  };
  openingBalance: {
    amount: number;
    debit: number;
    credit: number;
  };
  periodTotals: {
    debit: number;
    credit: number;
  };
  closingBalance: {
    amount: number;
    debit: number;
    credit: number;
  };
  entries: GeneralLedgerEntry[];
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

type AccountAggregateBucket = {
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
};

type RawAccountAggRow = {
  account: string;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
};

type RawCustomerAggRow = {
  customerId: string;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
};

@Injectable()
export class TrialBalanceService {
  constructor(private prisma: PrismaService) {}

  /**
   * محاسبه تراز آزمایشی ۴ و ۸ ستونی استاندارد حسابداری ایران
   */
  async getTrialBalance(params: {
    from?: string;
    to?: string;
    includeZero?: boolean;
    includeCustomerDetails?: boolean;
  }): Promise<TrialBalanceReport> {
    const { fromDate, toDate } = parseVoucherDateRange(params.from, params.to);
    const includeZero = params.includeZero ?? false;
    const includeCustomerDetails = params.includeCustomerDetails ?? true;

    const accounts = Object.keys(ACCOUNT_MAPPING) as FixedAccount[];
    const moeinData = new Map<FixedAccount, AccountAggregateBucket>();
    for (const acc of accounts) {
      moeinData.set(acc, {
        openingDebit: 0,
        openingCredit: 0,
        periodDebit: 0,
        periodCredit: 0,
      });
    }

    const customerAgg: Record<string, AccountAggregateBucket> = {};

    const prismaRaw = this.prisma as unknown as {
      $queryRaw?: <T = unknown>(query: Prisma.Sql) => Promise<T>;
    };

    if (typeof prismaRaw.$queryRaw === 'function') {
      const fromUtcSql = fromDate
        ? Prisma.sql`(${fromDate.toISOString()}::timestamptz AT TIME ZONE 'UTC')`
        : null;
      const toUtcSql = toDate
        ? Prisma.sql`(${toDate.toISOString()}::timestamptz AT TIME ZONE 'UTC')`
        : null;

      const toWhere = toUtcSql
        ? Prisma.sql`v."createdAt" <= ${toUtcSql}`
        : Prisma.sql`TRUE`;
      const openingCond = fromUtcSql
        ? Prisma.sql`v."createdAt" < ${fromUtcSql}`
        : Prisma.sql`FALSE`;
      const periodFromCond = fromUtcSql
        ? Prisma.sql`v."createdAt" >= ${fromUtcSql}`
        : Prisma.sql`TRUE`;
      const periodToCond = toUtcSql
        ? Prisma.sql`v."createdAt" <= ${toUtcSql}`
        : Prisma.sql`TRUE`;

      const accountRows = await prismaRaw.$queryRaw<RawAccountAggRow[]>(Prisma.sql`
        SELECT
          vl."account"::text AS "account",
          COALESCE(SUM(CASE WHEN ${openingCond} AND vl."amount" > 0 THEN vl."amount" ELSE 0 END), 0)::double precision AS "openingDebit",
          COALESCE(SUM(CASE WHEN ${openingCond} AND vl."amount" < 0 THEN -vl."amount" ELSE 0 END), 0)::double precision AS "openingCredit",
          COALESCE(SUM(CASE WHEN (${periodFromCond}) AND (${periodToCond}) AND vl."amount" > 0 THEN vl."amount" ELSE 0 END), 0)::double precision AS "periodDebit",
          COALESCE(SUM(CASE WHEN (${periodFromCond}) AND (${periodToCond}) AND vl."amount" < 0 THEN -vl."amount" ELSE 0 END), 0)::double precision AS "periodCredit"
        FROM "VoucherLine" vl
        INNER JOIN "Voucher" v ON v."id" = vl."voucherId"
        WHERE ${toWhere}
        GROUP BY vl."account"
      `);

      for (const r of accountRows) {
        const acc = r.account as FixedAccount;
        const bucket = moeinData.get(acc) ?? {
          openingDebit: 0,
          openingCredit: 0,
          periodDebit: 0,
          periodCredit: 0,
        };
        bucket.openingDebit += Number(r.openingDebit ?? 0);
        bucket.openingCredit += Number(r.openingCredit ?? 0);
        bucket.periodDebit += Number(r.periodDebit ?? 0);
        bucket.periodCredit += Number(r.periodCredit ?? 0);
        moeinData.set(acc, bucket);
      }

      if (includeCustomerDetails) {
        const custRows = await prismaRaw.$queryRaw<RawCustomerAggRow[]>(Prisma.sql`
          SELECT
            vl."customerId" AS "customerId",
            COALESCE(SUM(CASE WHEN ${openingCond} AND vl."amount" > 0 THEN vl."amount" ELSE 0 END), 0)::double precision AS "openingDebit",
            COALESCE(SUM(CASE WHEN ${openingCond} AND vl."amount" < 0 THEN -vl."amount" ELSE 0 END), 0)::double precision AS "openingCredit",
            COALESCE(SUM(CASE WHEN (${periodFromCond}) AND (${periodToCond}) AND vl."amount" > 0 THEN vl."amount" ELSE 0 END), 0)::double precision AS "periodDebit",
            COALESCE(SUM(CASE WHEN (${periodFromCond}) AND (${periodToCond}) AND vl."amount" < 0 THEN -vl."amount" ELSE 0 END), 0)::double precision AS "periodCredit"
          FROM "VoucherLine" vl
          INNER JOIN "Voucher" v ON v."id" = vl."voucherId"
          WHERE vl."account" = ${FixedAccount.CUSTOMERS}::"FixedAccount"
            AND vl."customerId" IS NOT NULL
            AND ${toWhere}
          GROUP BY vl."customerId"
        `);

        for (const r of custRows) {
          customerAgg[r.customerId] = {
            openingDebit: Number(r.openingDebit ?? 0),
            openingCredit: Number(r.openingCredit ?? 0),
            periodDebit: Number(r.periodDebit ?? 0),
            periodCredit: Number(r.periodCredit ?? 0),
          };
        }
      }
    } else {
      const lines = await this.prisma.voucherLine.findMany({
        where: toDate ? { voucher: { createdAt: { lte: toDate } } } : undefined,
        select: {
          id: true,
          account: true,
          amount: true,
          customerId: true,
          voucher: {
            select: {
              createdAt: true,
            },
          },
        },
      });

      for (const l of lines) {
        const vDate = l.voucher.createdAt;
        const isOpening = fromDate && vDate < fromDate;
        const isInPeriod =
          (!fromDate || vDate >= fromDate) && (!toDate || vDate <= toDate);

        const debit = l.amount > 0 ? l.amount : 0;
        const credit = l.amount < 0 ? -l.amount : 0;

        if (!moeinData.has(l.account)) {
          moeinData.set(l.account, {
            openingDebit: 0,
            openingCredit: 0,
            periodDebit: 0,
            periodCredit: 0,
          });
        }
        const bucket = moeinData.get(l.account)!;

        if (isOpening) {
          bucket.openingDebit += debit;
          bucket.openingCredit += credit;

          if (l.customerId && l.account === FixedAccount.CUSTOMERS) {
            if (!customerAgg[l.customerId]) {
              customerAgg[l.customerId] = {
                openingDebit: 0,
                openingCredit: 0,
                periodDebit: 0,
                periodCredit: 0,
              };
            }
            customerAgg[l.customerId].openingDebit += debit;
            customerAgg[l.customerId].openingCredit += credit;
          }
        } else if (isInPeriod) {
          bucket.periodDebit += debit;
          bucket.periodCredit += credit;

          if (l.customerId && l.account === FixedAccount.CUSTOMERS) {
            if (!customerAgg[l.customerId]) {
              customerAgg[l.customerId] = {
                openingDebit: 0,
                openingCredit: 0,
                periodDebit: 0,
                periodCredit: 0,
              };
            }
            customerAgg[l.customerId].periodDebit += debit;
            customerAgg[l.customerId].periodCredit += credit;
          }
        }
      }
    }

    // ساخت ردیف‌های معین
    const moeins: TrialBalanceItem[] = [];

    for (const acc of accounts) {
      const meta = ACCOUNT_MAPPING[acc];
      const d = moeinData.get(acc)!;

      const openingNet = d.openingDebit - d.openingCredit;
      const openingDebitBal = openingNet > 0 ? openingNet : 0;
      const openingCreditBal = openingNet < 0 ? Math.abs(openingNet) : 0;

      const cumulativeDebit = openingDebitBal + d.periodDebit;
      const cumulativeCredit = openingCreditBal + d.periodCredit;

      const closingNet = cumulativeDebit - cumulativeCredit;
      const closingDebitBal = closingNet > 0 ? closingNet : 0;
      const closingCreditBal = closingNet < 0 ? Math.abs(closingNet) : 0;

      const hasActivity =
        d.openingDebit > 0 ||
        d.openingCredit > 0 ||
        d.periodDebit > 0 ||
        d.periodCredit > 0;

      if (!includeZero && !hasActivity) continue;

      moeins.push({
        code: meta.moeinCode,
        name: meta.moeinName,
        level: 'MOEIN',
        fixedAccount: acc,
        parentCode: meta.kolCode,
        debitTurn: cumulativeDebit,
        creditTurn: cumulativeCredit,
        debitBalance: closingDebitBal,
        creditBalance: closingCreditBal,
        openingDebitBalance: openingDebitBal,
        openingCreditBalance: openingCreditBal,
        periodDebit: d.periodDebit,
        periodCredit: d.periodCredit,
        cumulativeDebit,
        cumulativeCredit,
        closingDebitBalance: closingDebitBal,
        closingCreditBalance: closingCreditBal,
      });
    }

    // تجمیع سطوح کل (Kol)
    const kolMap = new Map<string, TrialBalanceItem>();

    for (const m of moeins) {
      const meta = ACCOUNT_MAPPING[m.fixedAccount!];
      const kolCode = meta.kolCode;

      if (!kolMap.has(kolCode)) {
        kolMap.set(kolCode, {
          code: kolCode,
          name: meta.kolName,
          level: 'KOL',
          parentCode: meta.groupCode,
          debitTurn: 0,
          creditTurn: 0,
          debitBalance: 0,
          creditBalance: 0,
          openingDebitBalance: 0,
          openingCreditBalance: 0,
          periodDebit: 0,
          periodCredit: 0,
          cumulativeDebit: 0,
          cumulativeCredit: 0,
          closingDebitBalance: 0,
          closingCreditBalance: 0,
        });
      }

      const kol = kolMap.get(kolCode)!;
      kol.openingDebitBalance += m.openingDebitBalance;
      kol.openingCreditBalance += m.openingCreditBalance;
      kol.periodDebit += m.periodDebit;
      kol.periodCredit += m.periodCredit;
      kol.cumulativeDebit += m.cumulativeDebit;
      kol.cumulativeCredit += m.cumulativeCredit;
      kol.closingDebitBalance += m.closingDebitBalance;
      kol.closingCreditBalance += m.closingCreditBalance;
      kol.debitTurn += m.debitTurn;
      kol.creditTurn += m.creditTurn;
      kol.debitBalance += m.debitBalance;
      kol.creditBalance += m.creditBalance;
    }

    const kols = Array.from(kolMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code),
    );

    // تجمیع سطوح گروه (Group)
    const groupMap = new Map<string, TrialBalanceItem>();

    for (const k of kols) {
      const groupCode = k.parentCode!;
      const groupDef = CHART_OF_ACCOUNTS.find((g) => g.groupCode === groupCode);
      const groupName = groupDef ? groupDef.groupName : `گروه ${groupCode}`;

      if (!groupMap.has(groupCode)) {
        groupMap.set(groupCode, {
          code: groupCode,
          name: groupName,
          level: 'GROUP',
          debitTurn: 0,
          creditTurn: 0,
          debitBalance: 0,
          creditBalance: 0,
          openingDebitBalance: 0,
          openingCreditBalance: 0,
          periodDebit: 0,
          periodCredit: 0,
          cumulativeDebit: 0,
          cumulativeCredit: 0,
          closingDebitBalance: 0,
          closingCreditBalance: 0,
        });
      }

      const grp = groupMap.get(groupCode)!;
      grp.openingDebitBalance += k.openingDebitBalance;
      grp.openingCreditBalance += k.openingCreditBalance;
      grp.periodDebit += k.periodDebit;
      grp.periodCredit += k.periodCredit;
      grp.cumulativeDebit += k.cumulativeDebit;
      grp.cumulativeCredit += k.cumulativeCredit;
      grp.closingDebitBalance += k.closingDebitBalance;
      grp.closingCreditBalance += k.closingCreditBalance;
      grp.debitTurn += k.debitTurn;
      grp.creditTurn += k.creditTurn;
      grp.debitBalance += k.debitBalance;
      grp.creditBalance += k.creditBalance;
    }

    const groups = Array.from(groupMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code),
    );

    // تفصیلی مشتریان
    let customerDetails: CustomerDetailItem[] | undefined = undefined;
    if (includeCustomerDetails && Object.keys(customerAgg).length > 0) {
      const custIds = Object.keys(customerAgg);
      const dbCusts = await this.prisma.customer.findMany({
        where: { id: { in: custIds } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phones: { select: { phone: true }, take: 1 },
        },
      });
      const custNameMap = new Map(
        dbCusts.map((c) => [
          c.id,
          {
            name: [c.firstName, c.lastName].filter(Boolean).join(' ') || 'بی‌نام',
            phone: c.phones[0]?.phone ?? null,
          },
        ]),
      );

      customerDetails = custIds.map((cid) => {
        const d = customerAgg[cid];
        const cInfo = custNameMap.get(cid);

        const opNet = d.openingDebit - d.openingCredit;
        const opDebBal = opNet > 0 ? opNet : 0;
        const opCrdBal = opNet < 0 ? Math.abs(opNet) : 0;

        const cumDeb = opDebBal + d.periodDebit;
        const cumCrd = opCrdBal + d.periodCredit;

        const clNet = cumDeb - cumCrd;
        const clDebBal = clNet > 0 ? clNet : 0;
        const clCrdBal = clNet < 0 ? Math.abs(clNet) : 0;

        return {
          customerId: cid,
          customerName: cInfo?.name || cid,
          customerPhone: cInfo?.phone,
          debitTurn: cumDeb,
          creditTurn: cumCrd,
          debitBalance: clDebBal,
          creditBalance: clCrdBal,
          openingDebitBalance: opDebBal,
          openingCreditBalance: opCrdBal,
          periodDebit: d.periodDebit,
          periodCredit: d.periodCredit,
          cumulativeDebit: cumDeb,
          cumulativeCredit: cumCrd,
          closingDebitBalance: clDebBal,
          closingCreditBalance: clCrdBal,
        };
      });

      customerDetails.sort((a, b) => b.closingDebitBalance - a.closingDebitBalance);
    }

    // مجموع کل
    let totalDebitTurn = 0;
    let totalCreditTurn = 0;
    let totalDebitBalance = 0;
    let totalCreditBalance = 0;

    let totalOpeningDebitBalance = 0;
    let totalOpeningCreditBalance = 0;
    let totalPeriodDebit = 0;
    let totalPeriodCredit = 0;
    let totalCumulativeDebit = 0;
    let totalCumulativeCredit = 0;
    let totalClosingDebitBalance = 0;
    let totalClosingCreditBalance = 0;

    for (const m of moeins) {
      totalDebitTurn += m.debitTurn;
      totalCreditTurn += m.creditTurn;
      totalDebitBalance += m.debitBalance;
      totalCreditBalance += m.creditBalance;

      totalOpeningDebitBalance += m.openingDebitBalance;
      totalOpeningCreditBalance += m.openingCreditBalance;
      totalPeriodDebit += m.periodDebit;
      totalPeriodCredit += m.periodCredit;
      totalCumulativeDebit += m.cumulativeDebit;
      totalCumulativeCredit += m.cumulativeCredit;
      totalClosingDebitBalance += m.closingDebitBalance;
      totalClosingCreditBalance += m.closingCreditBalance;
    }

    const isBalanced =
      Math.abs(totalClosingDebitBalance - totalClosingCreditBalance) < 1 &&
      Math.abs(totalPeriodDebit - totalPeriodCredit) < 1;

    return {
      generatedAt: new Date(),
      dateRange: {
        from: params.from ?? null,
        to: params.to ?? null,
      },
      isBalanced,
      totals: {
        totalDebitTurn,
        totalCreditTurn,
        totalDebitBalance,
        totalCreditBalance,
        totalOpeningDebitBalance,
        totalOpeningCreditBalance,
        totalPeriodDebit,
        totalPeriodCredit,
        totalCumulativeDebit,
        totalCumulativeCredit,
        totalClosingDebitBalance,
        totalClosingCreditBalance,
      },
      groups,
      kols,
      moeins,
      customerDetails,
    };
  }

  /**
   * گزارش دفتر کل / دفتر معین به همراه مانده شناور برای یک حساب
   */
  async getGeneralLedger(
    account: FixedAccount,
    params: {
      from?: string;
      to?: string;
      customerId?: string;
      page?: number | string;
      limit?: number | string;
    },
  ): Promise<GeneralLedgerReport> {
    const meta = ACCOUNT_MAPPING[account];
    if (!meta) {
      throw new NotFoundException(`حساب ${account} تعریف نشده است`);
    }

    const { fromDate, toDate } = parseVoucherDateRange(params.from, params.to);
    const pagination = parsePaginationParams(params.page, params.limit);
    const cleanCustomerId = params.customerId?.trim() || undefined;
    const supportsCustomerFilter =
      account === FixedAccount.CUSTOMERS ||
      account === FixedAccount.REFUND_PAYABLE;
    const activeCustomerId = supportsCustomerFilter ? cleanCustomerId : undefined;

    const prismaLine = this.prisma.voucherLine as unknown as {
      aggregate?: (args: Prisma.VoucherLineAggregateArgs) => Promise<{ _sum: { amount: number | null } }>;
      count?: (args: Prisma.VoucherLineCountArgs) => Promise<number>;
      findMany: typeof this.prisma.voucherLine.findMany;
    };
    const prismaRaw = this.prisma as unknown as {
      $queryRaw?: <T = unknown>(query: Prisma.Sql) => Promise<T>;
    };

    // ۱. محاسبه مانده ابتدای دوره (قبل از from) در دیتابیس
    let openingAmount = 0;
    if (fromDate) {
      const whereBefore: Prisma.VoucherLineWhereInput = {
        account,
        voucher: {
          createdAt: { lt: fromDate },
        },
      };
      if (activeCustomerId) {
        whereBefore.customerId = activeCustomerId;
      }

      if (typeof prismaLine.aggregate === 'function') {
        const agg = await prismaLine.aggregate({
          where: whereBefore,
          _sum: { amount: true },
        });
        openingAmount = Number(agg._sum.amount ?? 0);
      } else {
        const beforeLines = await this.prisma.voucherLine.findMany({
          where: whereBefore,
          select: { amount: true },
        });
        openingAmount = beforeLines.reduce((acc, l) => acc + l.amount, 0);
      }
    }

    // ۲. دریافت گردش‌های طی دوره (با پشتیبانی از صفحه‌بندی و حفظ مانده شناور)
    const wherePeriod: Prisma.VoucherLineWhereInput = {
      account,
      voucher: {
        ...(fromDate || toDate
          ? {
              createdAt: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      },
    };
    if (activeCustomerId) {
      wherePeriod.customerId = activeCustomerId;
    }

    const deterministicOrder: Prisma.VoucherLineOrderByWithRelationInput[] = [
      { voucher: { createdAt: 'asc' } },
      { voucher: { number: 'asc' } },
      { id: 'asc' },
    ];

    let totalCount = 0;
    let periodDebit = 0;
    let periodCredit = 0;
    let priorPeriodSum = 0;
    let periodLines: Array<{
      id: string;
      account: FixedAccount;
      amount: number;
      customerId: string | null;
      note: string | null;
      voucher: {
        id: string;
        number: number;
        sourceType: VoucherSourceType;
        sourceId: string;
        createdAt: Date;
        note: string | null;
      };
    }> = [];

    if (pagination) {
      if (
        typeof prismaLine.count === 'function' &&
        typeof prismaLine.aggregate === 'function'
      ) {
        const [cnt, debAgg, crdAgg, rows] = await Promise.all([
          prismaLine.count({ where: wherePeriod }),
          prismaLine.aggregate({
            where: { ...wherePeriod, amount: { gt: 0 } },
            _sum: { amount: true },
          }),
          prismaLine.aggregate({
            where: { ...wherePeriod, amount: { lt: 0 } },
            _sum: { amount: true },
          }),
          this.prisma.voucherLine.findMany({
            where: wherePeriod,
            include: {
              voucher: {
                select: {
                  id: true,
                  number: true,
                  sourceType: true,
                  sourceId: true,
                  createdAt: true,
                  note: true,
                },
              },
            },
            orderBy: deterministicOrder,
            skip: pagination.skip,
            take: pagination.limit,
          }),
        ]);
        totalCount = cnt;
        periodDebit = Number(debAgg._sum.amount ?? 0);
        periodCredit = -Number(crdAgg._sum.amount ?? 0);
        periodLines = rows;

        if (pagination.skip > 0 && rows.length > 0) {
          if (typeof prismaRaw.$queryRaw === 'function') {
            const custFilter = activeCustomerId
              ? Prisma.sql`AND vl."customerId" = ${activeCustomerId}`
              : Prisma.sql``;
            const fromFilter = fromDate
              ? Prisma.sql`AND v."createdAt" >= (${fromDate.toISOString()}::timestamptz AT TIME ZONE 'UTC')`
              : Prisma.sql``;
            const toFilter = toDate
              ? Prisma.sql`AND v."createdAt" <= (${toDate.toISOString()}::timestamptz AT TIME ZONE 'UTC')`
              : Prisma.sql``;
            const priorRows = await prismaRaw.$queryRaw<Array<{ total: number }>>(Prisma.sql`
              SELECT COALESCE(SUM(sub."amount"), 0)::double precision AS "total"
              FROM (
                SELECT vl."amount"
                FROM "VoucherLine" vl
                INNER JOIN "Voucher" v ON v."id" = vl."voucherId"
                WHERE vl."account" = ${account}::"FixedAccount"
                  ${custFilter}
                  ${fromFilter}
                  ${toFilter}
                ORDER BY v."createdAt" ASC, v."number" ASC, vl."id" ASC
                LIMIT ${pagination.skip}
              ) sub
            `);
            priorPeriodSum = Number(priorRows[0]?.total ?? 0);
          } else {
            const skippedRows = await this.prisma.voucherLine.findMany({
              where: wherePeriod,
              select: { amount: true },
              orderBy: deterministicOrder,
              take: pagination.skip,
            });
            priorPeriodSum = skippedRows.reduce((s, r) => s + r.amount, 0);
          }
        }
      } else {
        const allLines = await this.prisma.voucherLine.findMany({
          where: wherePeriod,
          include: {
            voucher: {
              select: {
                id: true,
                number: true,
                sourceType: true,
                sourceId: true,
                createdAt: true,
                note: true,
              },
            },
          },
          orderBy: deterministicOrder,
        });
        totalCount = allLines.length;
        for (const l of allLines) {
          if (l.amount > 0) periodDebit += l.amount;
          else if (l.amount < 0) periodCredit += -l.amount;
        }
        priorPeriodSum = allLines
          .slice(0, pagination.skip)
          .reduce((s, r) => s + r.amount, 0);
        periodLines = allLines.slice(
          pagination.skip,
          pagination.skip + pagination.limit,
        );
      }
    } else {
      periodLines = await this.prisma.voucherLine.findMany({
        where: wherePeriod,
        include: {
          voucher: {
            select: {
              id: true,
              number: true,
              sourceType: true,
              sourceId: true,
              createdAt: true,
              note: true,
            },
          },
        },
        orderBy: deterministicOrder,
      });
    }

    // استخراج طرف حساب‌ها و پیوند منبع به فاکتور
    const custIds = [
      ...new Set(
        periodLines.map((l) => l.customerId).filter((id): id is string => !!id),
      ),
    ];
    const purchaseSourceIds = [
      ...new Set(
        periodLines
          .filter(
            (l) =>
              l.voucher.sourceType === VoucherSourceType.PURCHASE_INVOICE ||
              l.voucher.sourceType === VoucherSourceType.PURCHASE_CANCEL,
          )
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const directInvoiceIds = [
      ...new Set(
        periodLines
          .filter(
            (l) =>
              l.voucher.sourceType === VoucherSourceType.SALE_INVOICE ||
              l.voucher.sourceType === VoucherSourceType.SALE_CANCEL ||
              l.voucher.sourceType === VoucherSourceType.PAYMENT_RECOMPOSE,
          )
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const returnIds = [
      ...new Set(
        periodLines
          .filter((l) => l.voucher.sourceType === VoucherSourceType.SALE_RETURN)
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const correctionIds = [
      ...new Set(
        periodLines
          .filter((l) => l.voucher.sourceType === VoucherSourceType.SALE_CORRECTION)
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const reversalIds = [
      ...new Set(
        periodLines
          .filter((l) => l.voucher.sourceType === VoucherSourceType.PAYMENT_REVERSAL)
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const chequeIds = [
      ...new Set(
        periodLines
          .filter(
            (l) =>
              l.voucher.sourceType === VoucherSourceType.CHEQUE_DEPOSIT ||
              l.voucher.sourceType === VoucherSourceType.CHEQUE_BOUNCED ||
              l.voucher.sourceType === VoucherSourceType.CHEQUE_CASHED,
          )
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const receiptIds = [
      ...new Set(
        periodLines
          .filter((l) => l.voucher.sourceType === VoucherSourceType.RECEIPT)
          .map((l) => l.voucher.sourceId),
      ),
    ];
    const payoutIds = [
      ...new Set(
        periodLines
          .filter((l) => l.voucher.sourceType === VoucherSourceType.CUSTOMER_PAYOUT)
          .map((l) => l.voucher.sourceId),
      ),
    ];

    const prismaModels = this.prisma as unknown as {
      saleInvoice?: { findMany?: (args: unknown) => Promise<Array<{ id: string }>> };
      saleReturn?: { findMany?: (args: unknown) => Promise<Array<{ id: string; invoiceId: string }>> };
      saleCorrection?: { findMany?: (args: unknown) => Promise<Array<{ id: string; invoiceId: string }>> };
      paymentReversal?: { findMany?: (args: unknown) => Promise<Array<{ id: string; invoiceId: string }>> };
      cheque?: {
        findMany?: (
          args: unknown,
        ) => Promise<Array<{ id: string; payment: { invoiceId: string } | null }>>;
      };
      receipt?: { findMany?: (args: unknown) => Promise<Array<{ id: string }>> };
      customerPayout?: { findMany?: (args: unknown) => Promise<Array<{ id: string }>> };
    };

    const hasSaleInvoice = typeof prismaModels.saleInvoice?.findMany === 'function';
    const hasSaleReturn = typeof prismaModels.saleReturn?.findMany === 'function';
    const hasSaleCorrection = typeof prismaModels.saleCorrection?.findMany === 'function';
    const hasPaymentReversal = typeof prismaModels.paymentReversal?.findMany === 'function';
    const hasCheque = typeof prismaModels.cheque?.findMany === 'function';
    const hasReceipt = typeof prismaModels.receipt?.findMany === 'function';
    const hasPayout = typeof prismaModels.customerPayout?.findMany === 'function';

    const [
      customers,
      purchases,
      saleInvoices,
      returns,
      corrections,
      reversals,
      cheques,
      receipts,
      payouts,
    ] = await Promise.all([
      custIds.length
        ? this.prisma.customer.findMany({
            where: { id: { in: custIds } },
            select: { id: true, firstName: true, lastName: true },
          })
        : Promise.resolve([]),
      purchaseSourceIds.length
        ? this.prisma.purchaseInvoice.findMany({
            where: { id: { in: purchaseSourceIds } },
            select: { id: true, supplier: { select: { id: true, name: true } } },
          })
        : Promise.resolve([]),
      directInvoiceIds.length && hasSaleInvoice
        ? prismaModels.saleInvoice!.findMany!({
            where: { id: { in: directInvoiceIds } },
            select: { id: true },
          })
        : Promise.resolve([]),
      returnIds.length && hasSaleReturn
        ? prismaModels.saleReturn!.findMany!({
            where: { id: { in: returnIds } },
            select: { id: true, invoiceId: true },
          })
        : Promise.resolve([]),
      correctionIds.length && hasSaleCorrection
        ? prismaModels.saleCorrection!.findMany!({
            where: { id: { in: correctionIds } },
            select: { id: true, invoiceId: true },
          })
        : Promise.resolve([]),
      reversalIds.length && hasPaymentReversal
        ? prismaModels.paymentReversal!.findMany!({
            where: { id: { in: reversalIds } },
            select: { id: true, invoiceId: true },
          })
        : Promise.resolve([]),
      chequeIds.length && hasCheque
        ? prismaModels.cheque!.findMany!({
            where: { id: { in: chequeIds } },
            select: { id: true, payment: { select: { invoiceId: true } } },
          })
        : Promise.resolve([]),
      receiptIds.length && hasReceipt
        ? prismaModels.receipt!.findMany!({
            where: { id: { in: receiptIds } },
            select: { id: true },
          })
        : Promise.resolve([]),
      payoutIds.length && hasPayout
        ? prismaModels.customerPayout!.findMany!({
            where: { id: { in: payoutIds } },
            select: { id: true },
          })
        : Promise.resolve([]),
    ]);

    const custNameMap = new Map(
      customers.map((c) => [
        c.id,
        [c.firstName, c.lastName].filter(Boolean).join(' '),
      ]),
    );
    const supplierByPurchase = new Map(purchases.map((p) => [p.id, p.supplier]));
    const existingPurchaseIds = new Set(purchases.map((p) => p.id));
    const existingInvoiceIds = new Set(saleInvoices.map((i) => i.id));
    const invoiceByReturn = new Map(returns.map((r) => [r.id, r.invoiceId]));
    const invoiceByCorrection = new Map(corrections.map((c) => [c.id, c.invoiceId]));
    const invoiceByReversal = new Map(reversals.map((r) => [r.id, r.invoiceId]));
    const chequeById = new Map(cheques.map((c) => [c.id, c]));
    const existingReceiptIds = new Set(receipts.map((r) => r.id));
    const existingPayoutIds = new Set(payouts.map((p) => p.id));

    // محاسبه مانده شناور و ساخت اقلام دفتر
    let currentBalance = openingAmount + priorPeriodSum;
    if (!pagination) {
      periodDebit = 0;
      periodCredit = 0;
    }

    const entries: GeneralLedgerEntry[] = periodLines.map((l) => {
      const debit = l.amount > 0 ? l.amount : 0;
      const credit = l.amount < 0 ? -l.amount : 0;
      if (!pagination) {
        periodDebit += debit;
        periodCredit += credit;
      }
      currentBalance += l.amount;

      const supplier = supplierByPurchase.get(l.voucher.sourceId);
      const custName = l.customerId ? custNameMap.get(l.customerId) : null;

      let counterparty: GeneralLedgerEntry['counterparty'] = null;
      if (supplier) {
        counterparty = {
          kind: 'SUPPLIER',
          id: supplier.id,
          name: supplier.name,
        };
      } else if (l.customerId && custName) {
        counterparty = {
          kind: 'CUSTOMER',
          id: l.customerId,
          name: custName,
        };
      }

      const st = l.voucher.sourceType;
      const sid = l.voucher.sourceId;
      let invoiceId: string | null = null;
      let sourceAvailable = true;

      if (
        st === VoucherSourceType.SALE_INVOICE ||
        st === VoucherSourceType.SALE_CANCEL ||
        st === VoucherSourceType.PAYMENT_RECOMPOSE
      ) {
        if (hasSaleInvoice) {
          sourceAvailable = existingInvoiceIds.has(sid);
          invoiceId = sourceAvailable ? sid : null;
        } else {
          invoiceId = sid;
        }
      } else if (st === VoucherSourceType.SALE_RETURN) {
        invoiceId = invoiceByReturn.get(sid) ?? null;
        if (hasSaleReturn && !invoiceId) sourceAvailable = false;
      } else if (st === VoucherSourceType.SALE_CORRECTION) {
        invoiceId = invoiceByCorrection.get(sid) ?? null;
        if (hasSaleCorrection && !invoiceId) sourceAvailable = false;
      } else if (st === VoucherSourceType.PAYMENT_REVERSAL) {
        invoiceId = invoiceByReversal.get(sid) ?? null;
        if (hasPaymentReversal && !invoiceId) sourceAvailable = false;
      } else if (
        st === VoucherSourceType.CHEQUE_DEPOSIT ||
        st === VoucherSourceType.CHEQUE_BOUNCED ||
        st === VoucherSourceType.CHEQUE_CASHED
      ) {
        const chq = chequeById.get(sid);
        if (hasCheque && !chq) sourceAvailable = false;
        invoiceId = chq?.payment?.invoiceId ?? null;
      } else if (
        st === VoucherSourceType.PURCHASE_INVOICE ||
        st === VoucherSourceType.PURCHASE_CANCEL
      ) {
        sourceAvailable = existingPurchaseIds.has(sid);
      } else if (st === VoucherSourceType.RECEIPT) {
        if (hasReceipt) sourceAvailable = existingReceiptIds.has(sid);
      } else if (st === VoucherSourceType.CUSTOMER_PAYOUT) {
        if (hasPayout) sourceAvailable = existingPayoutIds.has(sid);
      }

      return {
        lineId: l.id,
        voucherId: l.voucher.id,
        voucherNumber: l.voucher.number,
        date: l.voucher.createdAt,
        sourceType: st,
        sourceLabel: SOURCE_LABELS[st] ?? st,
        sourceId: sid,
        invoiceId,
        sourceAvailable,
        note: l.note || l.voucher.note,
        debit,
        credit,
        runningBalance: currentBalance,
        counterparty,
      };
    });

    const closingAmount = openingAmount + periodDebit - periodCredit;
    const opDebit = openingAmount > 0 ? openingAmount : 0;
    const opCredit = openingAmount < 0 ? -openingAmount : 0;
    const clDebit = closingAmount > 0 ? closingAmount : 0;
    const clCredit = closingAmount < 0 ? -closingAmount : 0;

    return {
      account,
      accountInfo: {
        code: meta.moeinCode,
        name: meta.moeinName,
        kolCode: meta.kolCode,
        kolName: meta.kolName,
        groupCode: meta.groupCode,
        groupName: meta.groupName,
        nature: meta.nature,
      },
      filter: {
        from: params.from ?? null,
        to: params.to ?? null,
        customerId: activeCustomerId,
      },
      openingBalance: {
        amount: openingAmount,
        debit: opDebit,
        credit: opCredit,
      },
      periodTotals: {
        debit: periodDebit,
        credit: periodCredit,
      },
      closingBalance: {
        amount: closingAmount,
        debit: clDebit,
        credit: clCredit,
      },
      entries,
      ...(pagination
        ? {
            meta: {
              total: totalCount,
              page: pagination.page,
              limit: pagination.limit,
              totalPages: Math.max(1, Math.ceil(totalCount / pagination.limit)),
            },
          }
        : {}),
    };
  }

  /**
   * دریافت ساختار استاندارد کدینگ حساب‌ها
   */
  getChartOfAccounts() {
    return {
      groups: CHART_OF_ACCOUNTS,
      mapping: ACCOUNT_MAPPING,
    };
  }
}
