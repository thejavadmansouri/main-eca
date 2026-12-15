import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { FixedAccount, Prisma, Role, VoucherSourceType } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  recordTreasuryInflow,
  recordTreasuryOutflow,
} from '../treasury/treasury-payments.util';
import { CreateManualVoucherDto } from './dto/create-manual-voucher.dto';
import { PostingService, VoucherLineInput } from './posting.service';
import { ACCOUNT_LABELS, SOURCE_LABELS } from './labels';
import { ReconciliationService } from './reconciliation.service';
import { TrialBalanceService } from './trial-balance.service';

/** هر سند در پاسخ — سرصفحه + خطوطِ برچسب‌خورده + لینکِ فاکتورِ مبدأ (اگر باشد). */
type VoucherOut = {
  id: string;
  number: number;
  sourceType: VoucherSourceType;
  sourceId: string;
  sourceLabel: string;
  note: string | null;
  userId: string | null;
  createdAt: Date;
  reversesVoucherId: string | null;
  /** فاکتوری که این سند به آن برمی‌گردد — برای مرجوعی/اصلاحیه از سندِ خودشان. */
  invoiceId: string | null;
  /** طرفِ حساب برای نمایش در دفتر روزنامه — فقط خواندنی، در محاسبات نقشی ندارد. */
  counterparty: {
    kind: 'CUSTOMER' | 'SUPPLIER';
    id: string;
    name: string;
  } | null;
  lines: {
    account: FixedAccount;
    accountLabel: string;
    amount: number;
    debit: number;
    credit: number;
    customerId: string | null;
    note: string | null;
  }[];
};

type RawVoucher = {
  id: string;
  number: number;
  sourceType: VoucherSourceType;
  sourceId: string;
  note: string | null;
  userId: string | null;
  createdAt: Date;
  reversesVoucherId: string | null;
  lines: {
    account: FixedAccount;
    amount: number;
    customerId: string | null;
    note: string | null;
  }[];
};

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseToEndDate(to: string): Date {
  const trimmed = to.trim();
  if (DATE_ONLY_RE.test(trimmed)) {
    return new Date(`${trimmed}T23:59:59.999Z`);
  }
  return new Date(trimmed);
}

/**
 * دفتر روزنامه — ساده، فقط ADMIN/MANAGER.
 *
 * UI صندوق‌دار هرگز به این‌جا نمی‌رسد؛ این صفحه برای مدیری است که می‌خواهد
 * «چی به چی» را ببیند: هر سند با خطوط بدهکار/بستانکار و لینک به سندِ مبدأ.
 */
@Controller('vouchers')
@Roles(Role.ADMIN, Role.MANAGER)
export class VouchersController {
  constructor(
    private prisma: PrismaService,
    private posting: PostingService,
    private reconciliation: ReconciliationService,
    private trialBalance: TrialBalanceService,
  ) {}

  /**
   * گزارش تراز آزمایشی ۴ و ۸ ستونی استاندارد ایران.
   */
  @Get('trial-balance')
  async getTrialBalance(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('includeZero') includeZero?: string,
    @Query('includeCustomerDetails') includeCustomerDetails?: string,
  ) {
    return this.trialBalance.getTrialBalance({
      from,
      to,
      includeZero: includeZero === 'true',
      includeCustomerDetails: includeCustomerDetails !== 'false',
    });
  }

  /**
   * درخت کدینگ سه سطحی استاندارد حسابداری ایران (گروه، کل، معین).
   */
  @Get('chart-of-accounts')
  async getChartOfAccounts() {
    return this.trialBalance.getChartOfAccounts();
  }

  /**
   * دفتر کل و معین به همراه مانده شناور برای یک حساب مشخص.
   */
  @Get('general-ledger/:account')
  async getGeneralLedger(
    @Param('account') account: FixedAccount,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('customerId') customerId?: string,
  ) {
    return this.trialBalance.getGeneralLedger(account, {
      from,
      to,
      customerId,
    });
  }

  /**
   * گزارشِ تطبیقِ سندری — مانده‌ی هر حساب از سندها در برابر مدلِ عملیاتی.
   *
   * روی دیتابیسِ «نقطهٔ شروعِ پاک» (همه‌ی اکشن‌ها سند دارند) باید همیشه سبز
   * باشد؛ اختلافِ غیرصفر یعنی پستینگِ یک اکشن از فرمولش جدا افتاده.
   */
  @Get('reconcile')
  async reconcileReport() {
    return this.reconciliation.reconcile();
  }

  @Post()
  async createManual(
    @Body() dto: CreateManualVoucherDto,
    @Req() req?: { user?: { userId?: string } },
  ) {
    if (!Array.isArray(dto.lines) || dto.lines.length < 2) {
      throw new BadRequestException('سند دستی باید حداقل ۲ سطر داشته باشد.');
    }

    let totalDebit = 0;
    let totalCredit = 0;
    const postingLines: VoucherLineInput[] = [];

    for (let i = 0; i < dto.lines.length; i++) {
      const line = dto.lines[i];
      const debit = Math.round(Number(line.debit ?? 0));
      const credit = Math.round(Number(line.credit ?? 0));

      if (!Number.isInteger(debit) || !Number.isInteger(credit) || debit < 0 || credit < 0) {
        throw new BadRequestException(`مبالغ سطر ${i + 1} باید عدد صحیح نامنفی باشند.`);
      }
      if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
        throw new BadRequestException(
          `در سطر ${i + 1} دقیقاً یکی از مقادیر بدهکار یا بستانکار باید بزرگ‌تر از صفر باشد.`,
        );
      }
      if (
        line.treasuryAccountId &&
        line.account !== FixedAccount.CASH &&
        line.account !== FixedAccount.BANK
      ) {
        throw new BadRequestException(
          `در سطر ${i + 1} حساب خزانه فقط برای خطوط صندوق یا بانک قابل انتخاب است.`,
        );
      }

      totalDebit += debit;
      totalCredit += credit;
      postingLines.push({
        account: line.account,
        amount: debit > 0 ? debit : -credit,
        customerId: line.customerId ?? null,
        treasuryAccountId: line.treasuryAccountId ?? null,
        note: line.note?.trim() || null,
      });
    }

    if (totalDebit <= 0 || totalDebit !== totalCredit) {
      throw new BadRequestException(
        `سند متوازن نیست: جمع بدهکار (${totalDebit}) باید برابر جمع بستانکار (${totalCredit}) و بزرگ‌تر از صفر باشد.`,
      );
    }

    const customIdem = dto.idempotencyKey?.trim();
    if (customIdem) {
      const existing = await this.prisma.voucher.findUnique({
        where: { idempotencyKey: customIdem },
        include: { lines: true },
      });
      if (existing) {
        const [out] = await this.toOut([existing]);
        return out;
      }
    }

    const customerIds = [
      ...new Set(postingLines.map((l) => l.customerId).filter((id): id is string => !!id)),
    ];
    if (customerIds.length > 0) {
      const foundCustomers = await this.prisma.customer.findMany({
        where: { id: { in: customerIds } },
        select: { id: true },
      });
      if (foundCustomers.length !== customerIds.length) {
        throw new NotFoundException('مشتری انتخاب‌شده در خطوط سند یافت نشد.');
      }
    }

    const treasuryIds = [
      ...new Set(
        postingLines.map((l) => l.treasuryAccountId).filter((id): id is string => !!id),
      ),
    ];
    const treasuryById = new Map<
      string,
      { id: string; name: string; type: string; isActive: boolean }
    >();
    if (treasuryIds.length > 0) {
      const foundAccounts = await this.prisma.treasuryAccount.findMany({
        where: { id: { in: treasuryIds } },
        select: { id: true, name: true, type: true, isActive: true },
      });
      if (foundAccounts.length !== treasuryIds.length) {
        throw new NotFoundException('حساب خزانهٔ انتخاب‌شده در خطوط سند یافت نشد.');
      }
      if (foundAccounts.some((a) => !a.isActive)) {
        throw new BadRequestException('حساب خزانهٔ انتخاب‌شده غیرفعال است.');
      }
      for (const acc of foundAccounts) {
        treasuryById.set(acc.id, acc);
      }
    }

    const sourceId = randomUUID();
    const idempotencyKey = customIdem || `manual:${sourceId}`;
    const note = dto.note?.trim() || 'سند حسابداری دستی';
    const userId = req?.user?.userId ?? null;

    const created = await this.prisma.$transaction(async (tx) => {
      const alreadyPosted = await tx.voucher.findUnique({
        where: { idempotencyKey },
        select: { id: true },
      });

      const posted = await this.posting.post(tx, {
        sourceType: VoucherSourceType.MANUAL,
        sourceId,
        idempotencyKey,
        lines: postingLines,
        note,
        userId,
      });

      if (!alreadyPosted) {
        for (const line of postingLines) {
          if (!line.treasuryAccountId) continue;
          const account = treasuryById.get(line.treasuryAccountId);
          if (!account) continue;
          const txNote = line.note || note;
          if (line.amount > 0) {
            await recordTreasuryInflow(tx, account, line.amount, txNote);
          } else if (line.amount < 0) {
            await recordTreasuryOutflow(tx, account, -line.amount, txNote);
          }
        }
      }

      return tx.voucher.findUniqueOrThrow({
        where: { id: posted.id },
        include: { lines: true },
      });
    });

    const [out] = await this.toOut([created]);
    return out;
  }

  @Get()
  async list(
    @Query('sourceType') sourceType?: string,
    @Query('sourceId') sourceId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    const where: Prisma.VoucherWhereInput = {};
    if (sourceType) where.sourceType = sourceType as VoucherSourceType;
    if (sourceId) where.sourceId = sourceId;
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from.trim());
      if (to) where.createdAt.lte = parseToEndDate(to);
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.voucher.findMany({
        where,
        include: { lines: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.voucher.count({ where }),
    ]);

    return {
      data: await this.toOut(data),
      meta: { total, page: Math.max(Number(page) || 1, 1), limit: take },
    };
  }

  /** سندِ یک منبع — «چی به چی»: از هر عدد تا فاکتور/رسیدِ مبدأ و برعکس. */
  @Get('source/:sourceType/:sourceId')
  async bySource(
    @Param('sourceType') sourceType: string,
    @Param('sourceId') sourceId: string,
  ) {
    const v = await this.prisma.voucher.findFirst({
      where: {
        sourceType: sourceType as VoucherSourceType,
        sourceId,
      },
      include: {
        lines: true,
        reversesVoucher: { include: { lines: true } },
        reversedBy: { include: { lines: true } },
      },
    });
    if (!v) return null;
    const [out] = await this.toOut([v]);
    return out;
  }

  /**
   * همه‌ی سندهایی که به یک فاکتور برمی‌گردند — «از فاکتور به سندهایش».
   *
   * فروش و ابطالش (sourceId = خودِ فاکتور)، مرجوعی‌ها و اصلاحیه‌هایش (از سندِ
   * خودشان)، و رسیدهایی که به این فاکتور تخصیص خورده‌اند. ترتیبِ زمانی صعودی —
   * همان ترتیبی که ردِ مالی اتفاق افتاده.
   */
  @Get('by-invoice/:invoiceId')
  async byInvoice(@Param('invoiceId') invoiceId: string) {
    const [saleRows, returns, corrections, allocations, reversals] =
      await Promise.all([
        this.prisma.voucher.findMany({
          where: {
            sourceType: {
              in: [
                VoucherSourceType.SALE_INVOICE,
                VoucherSourceType.SALE_CANCEL,
              ],
            },
            sourceId: invoiceId,
          },
          include: { lines: true },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.saleReturn.findMany({
          where: { invoiceId },
          select: { id: true },
        }),
        this.prisma.saleCorrection.findMany({
          where: { invoiceId },
          select: { id: true },
        }),
        this.prisma.receiptAllocation.findMany({
          where: { invoiceId },
          select: { receiptId: true },
        }),
        this.prisma.paymentReversal.findMany({
          where: { invoiceId },
          select: { id: true },
        }),
      ]);

    const returnIds = returns.map((r) => r.id);
    const correctionIds = corrections.map((c) => c.id);
    const receiptIds = [...new Set(allocations.map((a) => a.receiptId))];
    const reversalIds = reversals.map((r) => r.id);

    const [returnRows, correctionRows, receiptRows, reversalRows] =
      await Promise.all([
        returnIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.SALE_RETURN,
                sourceId: { in: returnIds },
              },
              include: { lines: true },
              orderBy: { createdAt: 'asc' },
            })
          : Promise.resolve([]),
        correctionIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.SALE_CORRECTION,
                sourceId: { in: correctionIds },
              },
              include: { lines: true },
              orderBy: { createdAt: 'asc' },
            })
          : Promise.resolve([]),
        receiptIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.RECEIPT,
                sourceId: { in: receiptIds },
              },
              include: { lines: true },
              orderBy: { createdAt: 'asc' },
            })
          : Promise.resolve([]),
        reversalIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.PAYMENT_REVERSAL,
                sourceId: { in: reversalIds },
              },
              include: { lines: true },
              orderBy: { createdAt: 'asc' },
            })
          : Promise.resolve([]),
      ]);

    const rows = [
      ...saleRows,
      ...returnRows,
      ...correctionRows,
      ...receiptRows,
      ...reversalRows,
    ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    return this.toOut(rows);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const v = await this.prisma.voucher.findUnique({
      where: { id },
      include: {
        lines: true,
        reversesVoucher: { include: { lines: true } },
        reversedBy: { include: { lines: true } },
      },
    });
    if (!v) return null;
    const [out] = await this.toOut([v]);
    return out;
  }

  /**
   * تبدیلِ سندهای خام به خروجیِ برچسب‌خورده + پیوندِ فاکتورِ مبدأ.
   *
   * پیوندِ فاکتور برای مرجوعی/اصلاحیه از خودِ سندِ مرجوعی/اصلاحیه می‌آید —
   * `sourceId`ِ سندِ مالی، شناسه‌ی مرجوعی است نه شناسه‌ی فاکتور. با دو کوئریِ
   * دسته‌ای (نه N+1) برای کل صفحه حل می‌شود.
   */
  private async toOut(rows: RawVoucher[]): Promise<VoucherOut[]> {
    if (!rows.length) return [];

    const returnIds = rows
      .filter((r) => r.sourceType === VoucherSourceType.SALE_RETURN)
      .map((r) => r.sourceId);
    const correctionIds = rows
      .filter((r) => r.sourceType === VoucherSourceType.SALE_CORRECTION)
      .map((r) => r.sourceId);
    const reversalIds = rows
      .filter((r) => r.sourceType === VoucherSourceType.PAYMENT_REVERSAL)
      .map((r) => r.sourceId);

    const purchaseIds = rows
      .filter(
        (r) =>
          r.sourceType === VoucherSourceType.PURCHASE_INVOICE ||
          r.sourceType === VoucherSourceType.PURCHASE_CANCEL,
      )
      .map((r) => r.sourceId);
    const customerIds = [
      ...new Set(
        rows.flatMap((r) =>
          r.lines.map((l) => l.customerId).filter((id): id is string => !!id),
        ),
      ),
    ];

    const [returns, corrections, reversals, customers, purchases] = await Promise.all([
      returnIds.length
        ? this.prisma.saleReturn.findMany({
            where: { id: { in: returnIds } },
            select: { id: true, invoiceId: true },
          })
        : Promise.resolve([]),
      correctionIds.length
        ? this.prisma.saleCorrection.findMany({
            where: { id: { in: correctionIds } },
            select: { id: true, invoiceId: true },
          })
        : Promise.resolve([]),
      reversalIds.length
        ? this.prisma.paymentReversal.findMany({
            where: { id: { in: reversalIds } },
            select: { id: true, invoiceId: true },
          })
        : Promise.resolve([]),
      customerIds.length
        ? this.prisma.customer.findMany({
            where: { id: { in: customerIds } },
            select: { id: true, firstName: true, lastName: true },
          })
        : Promise.resolve([]),
      purchaseIds.length
        ? this.prisma.purchaseInvoice.findMany({
            where: { id: { in: purchaseIds } },
            select: { id: true, supplier: { select: { id: true, name: true } } },
          })
        : Promise.resolve([]),
    ]);

    const customerName = new Map(
      customers.map((c) => [c.id, [c.firstName, c.lastName].filter(Boolean).join(' ')]),
    );
    const supplierByPurchase = new Map(purchases.map((p) => [p.id, p.supplier]));

    const invoiceByReturn = new Map(returns.map((r) => [r.id, r.invoiceId]));
    const invoiceByCorrection = new Map(
      corrections.map((c) => [c.id, c.invoiceId]),
    );
    const invoiceByReversal = new Map(
      reversals.map((r) => [r.id, r.invoiceId]),
    );

    return rows.map((v) => {
      const invoiceId =
        v.sourceType === VoucherSourceType.SALE_RETURN
          ? (invoiceByReturn.get(v.sourceId) ?? null)
          : v.sourceType === VoucherSourceType.SALE_CORRECTION
            ? (invoiceByCorrection.get(v.sourceId) ?? null)
            : v.sourceType === VoucherSourceType.PAYMENT_REVERSAL
              ? (invoiceByReversal.get(v.sourceId) ?? null)
              : v.sourceType === VoucherSourceType.SALE_INVOICE ||
                  v.sourceType === VoucherSourceType.SALE_CANCEL
                ? v.sourceId
                : null;

      const supplier = supplierByPurchase.get(v.sourceId);
      const lineCustomerId = v.lines.find((l) => l.customerId)?.customerId;
      const lineCustomerName = lineCustomerId ? customerName.get(lineCustomerId) : undefined;
      const counterparty: VoucherOut['counterparty'] = supplier
        ? { kind: 'SUPPLIER', id: supplier.id, name: supplier.name }
        : lineCustomerId && lineCustomerName !== undefined
          ? { kind: 'CUSTOMER', id: lineCustomerId, name: lineCustomerName }
          : null;

      return {
        ...v,
        sourceLabel: SOURCE_LABELS[v.sourceType] ?? v.sourceType,
        invoiceId,
        counterparty,
        lines: v.lines.map((l) => ({
          ...l,
          accountLabel: ACCOUNT_LABELS[l.account] ?? l.account,
          debit: l.amount > 0 ? l.amount : 0,
          credit: l.amount < 0 ? -l.amount : 0,
        })),
      };
    });
  }
}
