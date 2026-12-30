import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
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
  ledgerAccountForTreasuryType,
  recordTreasuryInflow,
  recordTreasuryOutflow,
} from '../treasury/treasury-payments.util';
import {
  CreateManualVoucherDto,
  ReverseManualVoucherDto,
} from './dto/create-manual-voucher.dto';
import { PostingService, VoucherLineInput } from './posting.service';
import { ACCOUNT_LABELS, SOURCE_LABELS } from './labels';
import { ReconciliationService } from './reconciliation.service';
import { TrialBalanceService } from './trial-balance.service';
import {
  parsePaginationParams,
  parseVoucherDateRange,
  parseVoucherSourceType,
} from './voucher-query.util';

const MANUAL_BLOCKED_CONTROL_ACCOUNTS = new Set<FixedAccount>([
  FixedAccount.CUSTOMERS,
  FixedAccount.SUPPLIERS,
  FixedAccount.CHEQUES,
  FixedAccount.CHEQUES_PAYABLE,
  FixedAccount.SALES,
  FixedAccount.SALES_RETURN,
  FixedAccount.DISCOUNT,
  FixedAccount.FINANCE_CHARGE,
]);

function assertMatchingManualVoucher(
  existing: {
    sourceType: VoucherSourceType;
    lines: {
      account: FixedAccount;
      amount: number;
      customerId: string | null;
      treasuryAccountId?: string | null;
    }[];
  },
  postingLines: VoucherLineInput[],
) {
  if (
    existing.sourceType !== VoucherSourceType.MANUAL ||
    existing.lines.length !== postingLines.length
  ) {
    throw new ConflictException(
      'کلید یکتای تکراری با محتوای متفاوت ارسال شده است.',
    );
  }
  for (let i = 0; i < postingLines.length; i++) {
    const e = existing.lines[i];
    const p = postingLines[i];
    if (
      e.account !== p.account ||
      e.amount !== p.amount ||
      (e.customerId ?? null) !== (p.customerId ?? null) ||
      (e.treasuryAccountId ?? null) !== (p.treasuryAccountId ?? null)
    ) {
      throw new ConflictException(
        'کلید یکتای تکراری با محتوای متفاوت ارسال شده است.',
      );
    }
  }
}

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
  reversedById?: string | null;
  reversedByNumber?: number | null;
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
    treasuryAccountId?: string | null;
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
  reversedBy?: { id: string; number: number }[];
  lines: {
    account: FixedAccount;
    amount: number;
    customerId: string | null;
    treasuryAccountId?: string | null;
    note: string | null;
  }[];
};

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
    parseVoucherDateRange(from, to);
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
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    parseVoucherDateRange(from, to);
    parsePaginationParams(page, limit);
    return this.trialBalance.getGeneralLedger(account, {
      from,
      to,
      customerId,
      page,
      limit,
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
      if (MANUAL_BLOCKED_CONTROL_ACCOUNTS.has(line.account)) {
        throw new BadRequestException(
          `حساب کنترلی «${ACCOUNT_LABELS[line.account] ?? line.account}» فقط از مسیر عملیات مبدأ (فاکتور، رسید، خرید یا چک) قابل ثبت است و در سند دستی مجاز نیست.`,
        );
      }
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
        include: { lines: true, reversedBy: { select: { id: true, number: true } } },
      });
      if (existing) {
        assertMatchingManualVoucher(existing, postingLines);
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
      for (let i = 0; i < postingLines.length; i++) {
        const l = postingLines[i];
        if (!l.treasuryAccountId) continue;
        const acc = treasuryById.get(l.treasuryAccountId);
        if (!acc) continue;
        const expected = ledgerAccountForTreasuryType(acc.type);
        if (l.account !== expected) {
          throw new BadRequestException(
            `در سطر ${i + 1} حساب خزانهٔ «${acc.name}» با سرفصل «${ACCOUNT_LABELS[l.account] ?? l.account}» هم‌خوانی ندارد.`,
          );
        }
      }
    }

    const sourceId = randomUUID();
    const idempotencyKey = customIdem || `manual:${sourceId}`;
    const note = dto.note?.trim() || 'سند حسابداری دستی';
    const userId = req?.user?.userId ?? null;

    const created = await this.prisma.$transaction(async (tx) => {
      if (
        customIdem &&
        typeof (tx as unknown as { $executeRaw?: unknown }).$executeRaw === 'function'
      ) {
        await (tx as unknown as {
          $executeRaw: (strings: TemplateStringsArray, ...vals: unknown[]) => Promise<unknown>;
        }).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${customIdem}))`;
      }

      const alreadyPosted = await tx.voucher.findUnique({
        where: { idempotencyKey },
        include: { lines: true, reversedBy: { select: { id: true, number: true } } },
      });
      if (alreadyPosted) {
        assertMatchingManualVoucher(alreadyPosted, postingLines);
        return alreadyPosted;
      }

      const posted = await this.posting.post(tx, {
        sourceType: VoucherSourceType.MANUAL,
        sourceId,
        idempotencyKey,
        lines: postingLines,
        note,
        userId,
      });

      for (const line of postingLines) {
        if (!line.treasuryAccountId) continue;
        const account = treasuryById.get(line.treasuryAccountId);
        if (!account) continue;
        const txNote = line.note || note;
        if (line.amount > 0) {
          await recordTreasuryInflow(tx, account, line.amount, txNote, posted.id);
        } else if (line.amount < 0) {
          await recordTreasuryOutflow(tx, account, -line.amount, txNote, posted.id);
        }
      }

      return tx.voucher.findUniqueOrThrow({
        where: { id: posted.id },
        include: { lines: true, reversedBy: { select: { id: true, number: true } } },
      });
    });

    const [out] = await this.toOut([created]);
    return out;
  }

  /**
   * ابطال ایمن سند حسابداری دستی با صدور سند معکوس (`reversesVoucherId`) و برگشت اتمیک خزانه.
   */
  @Post(':id/reverse')
  async reverseManual(
    @Param('id') id: string,
    @Body() dto?: ReverseManualVoucherDto,
    @Req() req?: { user?: { userId?: string } },
  ) {
    const customIdem = dto?.idempotencyKey?.trim() || undefined;
    const userId = req?.user?.userId ?? null;

    const reversed = await this.prisma.$transaction(async (tx) => {
      if (
        typeof (tx as unknown as { $queryRaw?: unknown }).$queryRaw === 'function'
      ) {
        await (tx as unknown as {
          $queryRaw: (strings: TemplateStringsArray, ...vals: unknown[]) => Promise<unknown>;
        }).$queryRaw`SELECT "id" FROM "Voucher" WHERE "id" = ${id} FOR UPDATE`;
      }

      const original = await tx.voucher.findUnique({
        where: { id },
        include: {
          lines: true,
          reversedBy: {
            select: { id: true, number: true, idempotencyKey: true },
          },
        },
      });
      if (!original) {
        throw new NotFoundException('سند مورد نظر یافت نشد.');
      }
      // Pre-migration salary and advance payments also used MANUAL.
      if (/^HR-(salary|advance)-/.test(original.idempotencyKey)) {
        throw new BadRequestException('سند حقوق و مساعده به پروندهٔ پرسنلی متصل است و جداگانه قابل ابطال نیست.');
      }
      if (original.sourceType !== VoucherSourceType.MANUAL) {
        throw new BadRequestException(
          'فقط اسناد حسابداری دستی از این مسیر قابل ابطال هستند.',
        );
      }
      if (original.reversesVoucherId) {
        throw new BadRequestException('سند معکوس قابل ابطال مجدد نیست.');
      }

      const existingReversal =
        original.reversedBy?.[0] ??
        (await tx.voucher.findUnique({
          where: { reversesVoucherId: original.id },
          select: { id: true, number: true, idempotencyKey: true },
        }));

      if (existingReversal) {
        if (customIdem && existingReversal.idempotencyKey === customIdem) {
          return tx.voucher.findUniqueOrThrow({
            where: { id: existingReversal.id },
            include: { lines: true, reversedBy: { select: { id: true, number: true } } },
          });
        }
        throw new ConflictException('این سند قبلاً معکوس (باطل) شده است.');
      }

      const treasuryIds = [
        ...new Set(
          original.lines
            .map((l) => l.treasuryAccountId)
            .filter((tid): tid is string => !!tid),
        ),
      ];
      const treasuryById = new Map<
        string,
        { id: string; name: string; type: string; isActive: boolean }
      >();
      if (treasuryIds.length > 0) {
        const accounts = await tx.treasuryAccount.findMany({
          where: { id: { in: treasuryIds } },
          select: { id: true, name: true, type: true, isActive: true },
        });
        if (accounts.length !== treasuryIds.length) {
          throw new NotFoundException('حساب خزانهٔ مرتبط با سند یافت نشد.');
        }
        for (const acc of accounts) {
          treasuryById.set(acc.id, acc);
        }
      }

      const reversedLines: VoucherLineInput[] = original.lines.map((l) => ({
        account: l.account,
        amount: -l.amount,
        customerId: l.customerId ?? null,
        treasuryAccountId: l.treasuryAccountId ?? null,
        note: l.note ? `معکوس: ${l.note}` : 'معکوس سند دستی',
      }));

      const note = dto?.note?.trim()
        ? `ابطال سند #${original.number}: ${dto.note.trim()}`
        : `سند معکوس (ابطال) سند دستی #${original.number}`;
      const idempotencyKey =
        customIdem || `manual-reverse:${original.id}:${randomUUID()}`;

      const posted = await this.posting.post(tx, {
        sourceType: VoucherSourceType.MANUAL,
        sourceId: original.id,
        idempotencyKey,
        lines: reversedLines,
        note,
        userId,
        reversesVoucherId: original.id,
      });

      for (const rl of reversedLines) {
        if (!rl.treasuryAccountId) continue;
        const account = treasuryById.get(rl.treasuryAccountId);
        if (!account) continue;
        const txNote = rl.note || note;
        if (rl.amount > 0) {
          await recordTreasuryInflow(tx, account, rl.amount, txNote, posted.id);
        } else if (rl.amount < 0) {
          await recordTreasuryOutflow(tx, account, -rl.amount, txNote, posted.id);
        }
      }

      return tx.voucher.findUniqueOrThrow({
        where: { id: posted.id },
        include: { lines: true, reversedBy: { select: { id: true, number: true } } },
      });
    });

    const [out] = await this.toOut([reversed]);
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
    const validSourceType = parseVoucherSourceType(sourceType);
    const { fromDate, toDate } = parseVoucherDateRange(from, to);
    const pagination = parsePaginationParams(page, limit) ?? {
      page: 1,
      limit: 50,
      skip: 0,
    };
    const take = Math.min(pagination.limit, 200);
    const skip = (pagination.page - 1) * take;

    const where: Prisma.VoucherWhereInput = {};
    if (validSourceType) where.sourceType = validSourceType;
    if (sourceId) where.sourceId = sourceId;
    if (fromDate || toDate) {
      where.createdAt = {};
      if (fromDate) where.createdAt.gte = fromDate;
      if (toDate) where.createdAt.lte = toDate;
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.voucher.findMany({
        where,
        include: {
          lines: true,
          reversedBy: { select: { id: true, number: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
        skip,
        take,
      }),
      this.prisma.voucher.count({ where }),
    ]);

    return {
      data: await this.toOut(data),
      meta: { total, page: pagination.page, limit: take },
    };
  }

  /**
   * سند(های) یک منبع — «چی به چی»: از هر عدد تا فاکتور/رسیدِ مبدأ و برعکس.
   *
   * برای سازگاری با کلاینتِ فعلی آخرین سند را در ریشه برمی‌گرداند و برای
   * منابع چندسندی (مانند چک دستی، قرارداد پروژه یا اصلاح پرداخت) کل آرایه را در
   * `vouchers` (به ترتیب زمانی صعودی) و `voucherCount` هم می‌آورد.
   */
  @Get('source/:sourceType/:sourceId')
  async bySource(
    @Param('sourceType') sourceType: string,
    @Param('sourceId') sourceId: string,
  ) {
    const validSourceType = parseVoucherSourceType(sourceType);
    if (!validSourceType || !sourceId?.trim()) {
      throw new BadRequestException('نوع و شناسهٔ سند مبدأ الزامی است.');
    }
    const rows = await this.prisma.voucher.findMany({
      where: {
        sourceType: validSourceType,
        sourceId,
      },
      include: {
        lines: true,
        reversesVoucher: { include: { lines: true } },
        reversedBy: { include: { lines: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
    });
    if (!rows.length) return null;
    const outs = await this.toOut(rows);
    return {
      ...outs[outs.length - 1],
      vouchers: outs,
      voucherCount: outs.length,
    };
  }

  /** فهرست کامل سندهای یک منبع به ترتیب زمانی (آرایهٔ تخت). */
  @Get('source/:sourceType/:sourceId/all')
  async allBySource(
    @Param('sourceType') sourceType: string,
    @Param('sourceId') sourceId: string,
  ) {
    const validSourceType = parseVoucherSourceType(sourceType);
    if (!validSourceType || !sourceId?.trim()) {
      throw new BadRequestException('نوع و شناسهٔ سند مبدأ الزامی است.');
    }
    const rows = await this.prisma.voucher.findMany({
      where: {
        sourceType: validSourceType,
        sourceId,
      },
      include: {
        lines: true,
        reversesVoucher: { include: { lines: true } },
        reversedBy: { include: { lines: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
    });
    return this.toOut(rows);
  }

  /**
   * همه‌ی سندهایی که به یک فاکتور برمی‌گردند — «از فاکتور به سندهایش».
   *
   * فروش، ابطال و اصلاح نحوه پرداخت (`sourceId = خودِ فاکتور`)، مرجوعی‌ها،
   * اصلاحیه‌ها، برگشت پرداخت، رسیدهای تخصیص‌یافته و سندهای چرخهٔ چک‌های فاکتور.
   */
  @Get('by-invoice/:invoiceId')
  async byInvoice(@Param('invoiceId') invoiceId: string) {
    const hasChequeModel =
      typeof (this.prisma as unknown as { cheque?: { findMany?: unknown } }).cheque
        ?.findMany === 'function';

    const [saleRows, returns, corrections, allocations, reversals, cheques] =
      await Promise.all([
        this.prisma.voucher.findMany({
          where: {
            sourceType: {
              in: [
                VoucherSourceType.SALE_INVOICE,
                VoucherSourceType.SALE_CANCEL,
                VoucherSourceType.PAYMENT_RECOMPOSE,
              ],
            },
            sourceId: invoiceId,
          },
          include: { lines: true },
          orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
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
        hasChequeModel
          ? this.prisma.cheque.findMany({
              where: {
                OR: [
                  { payment: { invoiceId } },
                  {
                    receiptPayment: {
                      receipt: { allocations: { some: { invoiceId } } },
                    },
                  },
                ],
              },
              select: { id: true },
            })
          : Promise.resolve([]),
      ]);

    const returnIds = returns.map((r) => r.id);
    const correctionIds = corrections.map((c) => c.id);
    const receiptIds = [...new Set(allocations.map((a) => a.receiptId))];
    const reversalIds = reversals.map((r) => r.id);
    const chequeIds = [...new Set(cheques.map((c) => c.id))];

    const [returnRows, correctionRows, receiptRows, reversalRows, chequeRows] =
      await Promise.all([
        returnIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.SALE_RETURN,
                sourceId: { in: returnIds },
              },
              include: { lines: true },
              orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
            })
          : Promise.resolve([]),
        correctionIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.SALE_CORRECTION,
                sourceId: { in: correctionIds },
              },
              include: { lines: true },
              orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
            })
          : Promise.resolve([]),
        receiptIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.RECEIPT,
                sourceId: { in: receiptIds },
              },
              include: { lines: true },
              orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
            })
          : Promise.resolve([]),
        reversalIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: VoucherSourceType.PAYMENT_REVERSAL,
                sourceId: { in: reversalIds },
              },
              include: { lines: true },
              orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
            })
          : Promise.resolve([]),
        chequeIds.length
          ? this.prisma.voucher.findMany({
              where: {
                sourceType: {
                  in: [
                    VoucherSourceType.CHEQUE_DEPOSIT,
                    VoucherSourceType.CHEQUE_BOUNCED,
                    VoucherSourceType.CHEQUE_CASHED,
                  ],
                },
                sourceId: { in: chequeIds },
              },
              include: { lines: true },
              orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
            })
          : Promise.resolve([]),
      ]);

    const rows = [
      ...saleRows,
      ...returnRows,
      ...correctionRows,
      ...receiptRows,
      ...reversalRows,
      ...chequeRows,
    ].sort(
      (a, b) =>
        a.createdAt.getTime() - b.createdAt.getTime() || a.number - b.number,
    );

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
    if (!v) {
      throw new NotFoundException('سند مورد نظر یافت نشد.');
    }
    const [out] = await this.toOut([v]);
    return out;
  }

  /**
   * تبدیلِ سندهای خام به خروجیِ برچسب‌خورده + پیوندِ فاکتورِ مبدأ.
   *
   * پیوندِ فاکتور برای مرجوعی/اصلاحیه از خودِ سندِ مرجوعی/اصلاحیه می‌آید —
   * `sourceId`ِ سندِ مالی، شناسه‌ی مرجوعی است نه شناسه‌ی فاکتور. با کوئری‌های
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
    const directInvoiceIds = rows
      .filter(
        (r) =>
          r.sourceType === VoucherSourceType.SALE_INVOICE ||
          r.sourceType === VoucherSourceType.SALE_CANCEL ||
          r.sourceType === VoucherSourceType.PAYMENT_RECOMPOSE,
      )
      .map((r) => r.sourceId);
    const chequeIds = rows
      .filter(
        (r) =>
          r.sourceType === VoucherSourceType.CHEQUE_DEPOSIT ||
          r.sourceType === VoucherSourceType.CHEQUE_BOUNCED ||
          r.sourceType === VoucherSourceType.CHEQUE_CASHED,
      )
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

    const prismaOpt = this.prisma as unknown as {
      saleInvoice?: { findMany?: (args: unknown) => Promise<Array<{ id: string }>> };
      cheque?: {
        findMany?: (
          args: unknown,
        ) => Promise<Array<{ id: string; payment: { invoiceId: string } | null }>>;
      };
    };
    const hasSaleInvoice = typeof prismaOpt.saleInvoice?.findMany === 'function';
    const hasCheque = typeof prismaOpt.cheque?.findMany === 'function';

    const [
      returns,
      corrections,
      reversals,
      customers,
      purchases,
      saleInvoices,
      cheques,
    ] = await Promise.all([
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
      directInvoiceIds.length && hasSaleInvoice
        ? prismaOpt.saleInvoice!.findMany!({
            where: { id: { in: directInvoiceIds } },
            select: { id: true },
          })
        : Promise.resolve([]),
      chequeIds.length && hasCheque
        ? prismaOpt.cheque!.findMany!({
            where: { id: { in: chequeIds } },
            select: { id: true, payment: { select: { invoiceId: true } } },
          })
        : Promise.resolve([]),
    ]);

    const customerName = new Map(
      customers.map((c) => [c.id, [c.firstName, c.lastName].filter(Boolean).join(' ')]),
    );
    const supplierByPurchase = new Map(purchases.map((p) => [p.id, p.supplier]));
    const existingInvoices = new Set(saleInvoices.map((i) => i.id));
    const invoiceByCheque = new Map(
      cheques.map((c) => [c.id, c.payment?.invoiceId ?? null]),
    );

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
                  v.sourceType === VoucherSourceType.SALE_CANCEL ||
                  v.sourceType === VoucherSourceType.PAYMENT_RECOMPOSE
                ? hasSaleInvoice
                  ? existingInvoices.has(v.sourceId)
                    ? v.sourceId
                    : null
                  : v.sourceId
                : v.sourceType === VoucherSourceType.CHEQUE_DEPOSIT ||
                    v.sourceType === VoucherSourceType.CHEQUE_BOUNCED ||
                    v.sourceType === VoucherSourceType.CHEQUE_CASHED
                  ? (invoiceByCheque.get(v.sourceId) ?? null)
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
        reversedById: v.reversedBy?.[0]?.id ?? null,
        reversedByNumber: v.reversedBy?.[0]?.number ?? null,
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
