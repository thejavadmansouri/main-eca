import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ChequeStatus,
  FixedAccount,
  PaymentMethod,
  Prisma,
  VoucherSourceType,
} from '@prisma/client';
import { getYear } from 'date-fns-jalali/getYear';
import { PrismaService } from '../prisma/prisma.service';
import { ChequesService } from '../sales/cheques.service';
import { PostingService } from '../vouchers/posting.service';
import {
  BounceChequeDto,
  ClearChequeDto,
  CreateTreasuryAccountDto,
  DepositChequeDto,
  EndorseChequeDto,
  RegisterChequeDto,
  TransferFundsDto,
  UpdateTreasuryAccountDto,
  UpdateTreasuryPaymentRulesDto,
} from './dto/treasury.dto';

/** چکی که از مسیر فروش (فاکتور/رسید) آمده، دفتر و سندش را خودِ فروش می‌نویسد. */
type LinkedCheque = {
  paymentId?: string | null;
  receiptPaymentId?: string | null;
};

@Injectable()
export class TreasuryService {
  private readonly logger = new Logger(TreasuryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cheques: ChequesService,
    private readonly posting: PostingService,
  ) {}

  /** چک متصل به فروش است؟ (سند و دفتر مشتری از قبل در فروش نوشته شده) */
  private isSalesLinked(cheque: LinkedCheque): boolean {
    return !!(cheque.paymentId || cheque.receiptPaymentId);
  }

  /** نوع حساب خزانه → حساب دفتر روزنامه. */
  private ledgerAccountOf(type: string): FixedAccount {
    return type === 'BANK' ? FixedAccount.BANK : FixedAccount.CASH;
  }

  // ───────────────────────── حساب‌های خزانه‌داری (بانک‌ها و صندوق‌ها) ─────────────────────────
  async getAccounts() {
    return this.prisma.treasuryAccount.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            depositedCheques: true,
            inTransactions: true,
            outTransactions: true,
          },
        },
      },
    });
  }

  async getAccountById(id: string) {
    const acc = await this.prisma.treasuryAccount.findUnique({
      where: { id },
      include: {
        depositedCheques: {
          orderBy: { dueDate: 'asc' },
        },
        inTransactions: {
          orderBy: { transactionDate: 'desc' },
          take: 20,
        },
        outTransactions: {
          orderBy: { transactionDate: 'desc' },
          take: 20,
        },
      },
    });
    if (!acc) throw new NotFoundException('حساب خزانه‌داری یافت نشد.');
    return acc;
  }

  async createAccount(dto: CreateTreasuryAccountDto) {
    const balance = dto.balance ? Number(dto.balance) : 0;

    return this.prisma.$transaction(async (tx) => {
      const account = await tx.treasuryAccount.create({
        data: {
          name: dto.name,
          type: dto.type || 'BANK',
          accountNumber: dto.accountNumber,
          iban: dto.iban,
          bankName: dto.bankName,
          branchName: dto.branchName,
          balance,
          posTerminalId: dto.posTerminalId,
          notes: dto.notes,
          isActive: true,
        },
      });

      // موجودی اولیه بدون سند، دفتر را از واقعیت جدا می‌کند؛ سند افتتاحیه با
      // اتصال به همین حساب ثبت می‌شود تا تطبیقِ حساب خزانه قابل انجام باشد.
      const opening = Math.round(balance);
      if (opening > 0) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_OPENING,
          sourceId: account.id,
          idempotencyKey: `treasury-opening:${account.id}`,
          lines: [
            {
              account: this.ledgerAccountOf(account.type),
              amount: opening,
              treasuryAccountId: account.id,
              note: 'موجودی افتتاحیه',
            },
            {
              account: FixedAccount.OPENING_BALANCE,
              amount: -opening,
              note: 'طرفِ سند افتتاحیه',
            },
          ],
          note: `موجودی افتتاحیهٔ ${account.name}`,
        });
      }

      return account;
    });
  }

  async updateAccount(id: string, dto: UpdateTreasuryAccountDto) {
    const acc = await this.prisma.treasuryAccount.findUnique({ where: { id } });
    if (!acc) throw new NotFoundException('حساب خزانه‌داری یافت نشد.');

    // موجودی فقط از مسیر تراکنش‌ها/چک‌ها تغییر می‌کند؛ ویرایش دستی مانده، دفتر را
    // از واقعیت جدا می‌کند. فقط مشخصات حساب قابل ویرایش است.
    return this.prisma.treasuryAccount.update({
      where: { id },
      data: {
        name: dto.name,
        accountNumber: dto.accountNumber,
        iban: dto.iban,
        bankName: dto.bankName,
        branchName: dto.branchName,
        posTerminalId: dto.posTerminalId,
        isActive: dto.isActive,
        notes: dto.notes,
      },
    });
  }

  // ───────────────────────── نگاشت روش پرداخت به حساب خزانه ─────────────────────────
  async getPaymentRules() {
    return this.prisma.treasuryPaymentRule.findMany({
      include: {
        treasuryAccount: {
          select: { id: true, name: true, type: true, isActive: true },
        },
      },
      orderBy: { method: 'asc' },
    });
  }

  async updatePaymentRules(dto: UpdateTreasuryPaymentRulesDto) {
    for (const rule of dto.rules) {
      const method = rule.method as PaymentMethod;

      if (!rule.treasuryAccountId) {
        await this.prisma.treasuryPaymentRule.deleteMany({ where: { method } });
        continue;
      }

      const account = await this.prisma.treasuryAccount.findUnique({
        where: { id: rule.treasuryAccountId },
        select: { id: true, isActive: true },
      });
      if (!account) throw new NotFoundException('حساب خزانه یافت نشد.');
      if (!account.isActive) {
        throw new BadRequestException('حساب خزانهٔ انتخابی غیرفعال است.');
      }

      await this.prisma.treasuryPaymentRule.upsert({
        where: { method },
        create: { method, treasuryAccountId: account.id },
        update: { treasuryAccountId: account.id },
      });
    }

    return this.getPaymentRules();
  }

  // ───────────────────────── مدیریت چک‌های صیادی و کارتابل خزانه ─────────────────────────
  async getCheques(filter?: {
    status?: string;
    chequeType?: string;
    q?: string;
    fromDate?: string;
    toDate?: string;
    isOverdue?: boolean;
  }) {
    const where: Prisma.ChequeWhereInput = {};

    if (filter?.status) {
      // ورودی query آزاد است؛ فقط مقادیر معتبر enum معنا دارند.
      if ((Object.values(ChequeStatus) as string[]).includes(filter.status)) {
        where.status = filter.status as ChequeStatus;
      }
    }

    if (filter?.chequeType) {
      where.chequeType = filter.chequeType;
    }

    if (filter?.isOverdue) {
      // فیلتر معوق نباید فیلتر وضعیتِ انتخابی کاربر را پاک کند.
      if (!where.status) where.status = { in: ['IN_HAND', 'DEPOSITED'] };
      where.dueDate = { lt: new Date() };
    }

    if (filter?.fromDate || filter?.toDate) {
      where.dueDate = {};
      if (filter.fromDate) where.dueDate.gte = new Date(filter.fromDate);
      if (filter.toDate) where.dueDate.lte = new Date(filter.toDate);
    }

    if (filter?.q) {
      const q = filter.q.trim();
      where.OR = [
        { number: { contains: q, mode: 'insensitive' } },
        { sayadId: { contains: q, mode: 'insensitive' } },
        { bankName: { contains: q, mode: 'insensitive' } },
        { holderName: { contains: q, mode: 'insensitive' } },
        { drawerNationalId: { contains: q, mode: 'insensitive' } },
      ];
    }

    const cheques = await this.prisma.cheque.findMany({
      where,
      orderBy: { dueDate: 'asc' },
      include: {
        targetAccount: { select: { id: true, name: true, bankName: true } },
        payment: {
          select: {
            amount: true,
            invoice: {
              select: {
                id: true,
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
                id: true,
                number: true,
                customer: { select: { firstName: true, lastName: true } },
              },
            },
          },
        },
      },
    });

    return cheques.map((ch) => {
      const cust =
        ch.payment?.invoice?.customer || ch.receiptPayment?.receipt?.customer;
      const customerName = cust
        ? `${cust.firstName || ''} ${cust.lastName || ''}`.trim()
        : ch.holderName || 'نامشخص';
      const effectiveAmount =
        ch.amount ?? ch.payment?.amount ?? ch.receiptPayment?.amount ?? 0;

      return {
        ...ch,
        customerName,
        effectiveAmount,
      };
    });
  }

  async getChequeAnalytics() {
    const allCheques = await this.prisma.cheque.findMany({
      include: {
        payment: { select: { amount: true } },
        receiptPayment: { select: { amount: true } },
      },
    });

    const now = new Date();
    const oneWeekLater = new Date(now.getTime() + 7 * 24 * 3600 * 1000);

    let inHandAmount = 0;
    let inHandCount = 0;
    let depositedAmount = 0;
    let depositedCount = 0;
    let cashedAmount = 0;
    let cashedCount = 0;
    let bouncedAmount = 0;
    let bouncedCount = 0;
    let overdueCount = 0;
    let overdueAmount = 0;
    let upcomingDueCount = 0;
    let upcomingDueAmount = 0;

    for (const c of allCheques) {
      const amt =
        c.amount ?? c.payment?.amount ?? c.receiptPayment?.amount ?? 0;
      if (c.status === 'IN_HAND') {
        inHandAmount += amt;
        inHandCount++;
      } else if (c.status === 'DEPOSITED') {
        depositedAmount += amt;
        depositedCount++;
      } else if (c.status === 'CASHED') {
        cashedAmount += amt;
        cashedCount++;
      } else if (c.status === 'BOUNCED') {
        bouncedAmount += amt;
        bouncedCount++;
      }

      if (['IN_HAND', 'DEPOSITED'].includes(c.status)) {
        if (new Date(c.dueDate) < now) {
          overdueCount++;
          overdueAmount += amt;
        } else if (new Date(c.dueDate) <= oneWeekLater) {
          upcomingDueCount++;
          upcomingDueAmount += amt;
        }
      }
    }

    return {
      inHandAmount,
      inHandCount,
      depositedAmount,
      depositedCount,
      cashedAmount,
      cashedCount,
      bouncedAmount,
      bouncedCount,
      overdueCount,
      overdueAmount,
      upcomingDueCount,
      upcomingDueAmount,
      totalTrackedCount: allCheques.length,
    };
  }

  async registerCheque(dto: RegisterChequeDto) {
    if (dto.sayadId) {
      const duplicate = await this.prisma.cheque.findFirst({
        where: { sayadId: dto.sayadId },
        select: { id: true, number: true },
      });
      if (duplicate) {
        throw new BadRequestException(
          `چکی با شناسهٔ صیادی ${dto.sayadId} قبلاً ثبت شده است.`,
        );
      }
    }

    const chequeType = dto.chequeType || 'RECEIVABLE';
    const amount = Math.round(Number(dto.amount));
    if (!(amount > 0)) {
      throw new BadRequestException('مبلغ چک باید بزرگ‌تر از صفر باشد.');
    }

    // چک دستی باید طرف حساب داشته باشد؛ وگرنه نمی‌شود سند دوبل نوشت.
    let customerId: string | null = null;
    let supplierId: string | null = null;
    if (chequeType === 'PAYABLE') {
      if (!dto.supplierId) {
        throw new BadRequestException(
          'برای چک پرداختی، تأمین‌کنندهٔ طرف حساب را انتخاب کنید.',
        );
      }
      const supplier = await this.prisma.supplier.findUnique({
        where: { id: dto.supplierId },
        select: { id: true },
      });
      if (!supplier) throw new NotFoundException('تأمین‌کننده یافت نشد.');
      supplierId = supplier.id;
    } else {
      if (!dto.customerId) {
        throw new BadRequestException(
          'برای چک دریافتی، مشتریِ طرف حساب را انتخاب کنید.',
        );
      }
      const customer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('مشتری یافت نشد.');
      customerId = customer.id;
    }

    return this.prisma.$transaction(async (tx) => {
      const cheque = await tx.cheque.create({
        data: {
          number: dto.number,
          sayadId: dto.sayadId,
          chequeType,
          amount,
          bankName: dto.bankName,
          branch: dto.branch,
          holderName: dto.holderName,
          drawerNationalId: dto.drawerNationalId,
          dueDate: new Date(dto.dueDate),
          status: ChequeStatus.IN_HAND,
          note: dto.note,
          customerId,
          supplierId,
        },
      });

      // دریافتی: چک‌های دریافتی بدهکار / بدهی مشتری بستانکار.
      // پرداختی: بدهی تأمین‌کننده بدهکار / اسناد پرداختنی بستانکار.
      const lines =
        chequeType === 'PAYABLE'
          ? [
              {
                account: FixedAccount.SUPPLIERS,
                amount,
                note: `تسویه با تأمین‌کننده بابت چک ${cheque.number}`,
              },
              {
                account: FixedAccount.CHEQUES_PAYABLE,
                amount: -amount,
                note: 'چک پرداختی صادر شد',
              },
            ]
          : [
              {
                account: FixedAccount.CHEQUES,
                amount,
                note: 'چک دریافتی ثبت شد',
              },
              {
                account: FixedAccount.CUSTOMERS,
                amount: -amount,
                customerId,
                note: `دریافت چک ${cheque.number}`,
              },
            ];

      await this.posting.post(tx, {
        sourceType: VoucherSourceType.TREASURY_CHEQUE,
        sourceId: cheque.id,
        idempotencyKey: `treasury-cheque-register:${cheque.id}`,
        lines,
        note: `ثبت چک ${cheque.number} در خزانه`,
      });

      if (chequeType !== 'PAYABLE' && customerId) {
        await tx.customerLedger.create({
          data: {
            customerId,
            type: 'RECEIPT',
            amount: -amount,
            note: `چک ${cheque.number} ثبت‌شده در خزانه`,
          },
        });
      }

      return cheque;
    });
  }

  async depositCheque(id: string, dto: DepositChequeDto) {
    const cheque = await this.prisma.cheque.findUnique({ where: { id } });
    if (!cheque) throw new NotFoundException('چک یافت نشد.');

    if (cheque.chequeType === 'PAYABLE') {
      throw new BadRequestException(
        'چک پرداختی برای سپردن به بانک نیست؛ فقط چک‌های دریافتی سپرده می‌شوند.',
      );
    }

    if (cheque.status !== 'IN_HAND') {
      throw new BadRequestException(
        'تنها چک‌های موجود نزد صندوق قابل واگذاری به بانک هستند.',
      );
    }

    const targetAccount = await this.prisma.treasuryAccount.findUnique({
      where: { id: dto.targetAccountId },
    });
    if (!targetAccount)
      throw new NotFoundException('حساب بانکی مقصد یافت نشد.');
    if (!targetAccount.isActive) {
      throw new BadRequestException('حساب بانکی مقصد غیرفعال است.');
    }
    if (targetAccount.type !== 'BANK') {
      throw new BadRequestException(
        'حساب مقصد سپردن چک باید از نوع بانکی باشد.',
      );
    }

    // چکِ فروش: سند «بانک / چک‌های دریافتی» و وضعیت را خودِ فروش می‌نویسد؛
    // خزانه فقط حساب بانکی مقصد را برای وصول بعدی نگه می‌دارد.
    if (this.isSalesLinked(cheque)) {
      await this.cheques.deposit(id);
      return this.prisma.cheque.update({
        where: { id },
        data: { targetAccountId: dto.targetAccountId },
      });
    }

    // چک دستی: سپردن به بانک یعنی «چک‌های دریافتی» → «بانک».
    const amount = Math.round(Number(cheque.amount ?? 0));
    return this.prisma.$transaction(async (tx) => {
      if (amount > 0) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-deposit:${id}`,
          lines: [
            {
              account: FixedAccount.BANK,
              amount,
              treasuryAccountId: dto.targetAccountId,
              note: 'سپردن چک به بانک',
            },
            {
              account: FixedAccount.CHEQUES,
              amount: -amount,
              note: 'چک از نزد ما خارج شد',
            },
          ],
          note: `سپردن چک ${cheque.number} به بانک`,
        });
      }

      return tx.cheque.update({
        where: { id },
        data: {
          status: ChequeStatus.DEPOSITED,
          targetAccountId: dto.targetAccountId,
        },
      });
    });
  }

  /**
   * وصول چک.
   *
   * چکِ فروش (متصل به فاکتور/رسید): سند و دفتر مشتری از قبل در ماژول فروش
   * نوشته شده؛ اینجا فقط وضعیت و موجودی عملیاتی بانک هم‌گام می‌شود.
   * چکِ دستیِ خزانه: فقط حرکت عملیاتی صندوق/بانک ثبت می‌شود.
   */
  async clearCheque(id: string, dto?: ClearChequeDto) {
    const cheque = await this.prisma.cheque.findUnique({
      where: { id },
      include: {
        payment: { select: { amount: true } },
        receiptPayment: { select: { amount: true } },
      },
    });
    if (!cheque) throw new NotFoundException('چک یافت نشد.');

    if (cheque.status === 'CASHED') {
      throw new ConflictException('این چک قبلاً وصول شده است.');
    }

    const clearable: string[] = ['IN_HAND', 'DEPOSITED', 'BOUNCED'];
    if (!clearable.includes(cheque.status)) {
      throw new BadRequestException(
        'این چک در وضعیت فعلی قابل وصول نیست (خرج‌شده/مسترد/باطل).',
      );
    }

    const amount =
      cheque.amount ??
      cheque.payment?.amount ??
      cheque.receiptPayment?.amount ??
      0;
    if (!(amount > 0)) {
      throw new BadRequestException(
        'مبلغ این چک ثبت نشده است و قابل وصول نیست.',
      );
    }

    const targetAccountId = dto?.targetAccountId || cheque.targetAccountId;
    if (!targetAccountId) {
      throw new BadRequestException('برای وصول چک، حساب مقصد را مشخص کنید.');
    }

    const targetAccount = await this.prisma.treasuryAccount.findUnique({
      where: { id: targetAccountId },
    });
    if (!targetAccount) throw new NotFoundException('حساب مقصد یافت نشد.');
    if (!targetAccount.isActive) {
      throw new BadRequestException('حساب مقصد غیرفعال است.');
    }

    // چک فروشِ سپرده‌شده: پول از روز سپردن در بانک است؛ وصول فقط وضعیت را
    // عوض می‌کند. برای چکِ نزد صندوق، ابتدا باید سپرده شود تا با سند فروش
    // (بانک/چک) هم‌سو بماند.
    if (this.isSalesLinked(cheque)) {
      if (cheque.status !== 'DEPOSITED') {
        throw new BadRequestException(
          'این چک فروش هنوز به بانک سپرده نشده است؛ ابتدا آن را سپرده و سپس وصول کنید.',
        );
      }
      if (targetAccount.type !== 'BANK') {
        throw new BadRequestException(
          'حساب وصول چکِ سپرده‌شده باید از نوع بانکی باشد.',
        );
      }

      // سند/دفتر و وضعیت CASHED را فروش می‌نویسد.
      await this.cheques.cash(id);

      return this.prisma.$transaction(async (tx) => {
        await tx.treasuryAccount.update({
          where: { id: targetAccountId },
          data: { balance: { increment: amount } },
        });

        const transactionNumber = await this.nextTransactionNumber(tx);
        await tx.treasuryTransaction.create({
          data: {
            transactionNumber,
            type: 'DEPOSIT',
            targetAccountId,
            amount,
            description: `وصول چک ${cheque.number} (دریافتی)`,
          },
        });

        return tx.cheque.update({
          where: { id },
          data: {
            status: ChequeStatus.CASHED,
            settledAt: dto?.clearDate ? new Date(dto.clearDate) : new Date(),
            targetAccountId,
          },
        });
      });
    }

    const isReceivable = cheque.chequeType !== 'PAYABLE';
    const wasBounced = cheque.status === 'BOUNCED';
    const counterAccount = this.ledgerAccountOf(targetAccount.type);

    return this.prisma.$transaction(async (tx) => {
      if (isReceivable) {
        await tx.treasuryAccount.update({
          where: { id: targetAccountId },
          data: { balance: { increment: amount } },
        });
      } else {
        if (wasBounced) {
          throw new BadRequestException(
            'چک پرداختیِ برگشتی دوباره وصول نمی‌شود؛ چک جدید صادر کنید.',
          );
        }
        // چک پرداختی: موجودی باید کافی باشد؛ وگرنه حساب منفی می‌شود.
        const debited = await tx.treasuryAccount.updateMany({
          where: { id: targetAccountId, balance: { gte: amount } },
          data: { balance: { decrement: amount } },
        });
        if (debited.count === 0) {
          throw new BadRequestException(
            'موجودی حساب برای وصول این چک پرداختی کافی نیست.',
          );
        }
      }

      // سند وصول (سپرده‌شده قبلاً در سپردن سند بانک/چک خورده است).
      if (isReceivable && cheque.status === 'IN_HAND') {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${cheque.status}`,
          lines: [
            {
              account: counterAccount,
              amount,
              treasuryAccountId: targetAccountId,
              note: 'وصول چک',
            },
            {
              account: FixedAccount.CHEQUES,
              amount: -amount,
              note: 'چک نقد شد',
            },
          ],
          note: `وصول چک ${cheque.number}`,
        });
      } else if (isReceivable && wasBounced) {
        if (!cheque.customerId) {
          throw new BadRequestException(
            'چک برگشتی به مشتری متصل نیست؛ امکان ثبت وصول مجدد وجود ندارد.',
          );
        }
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${cheque.status}`,
          lines: [
            {
              account: counterAccount,
              amount,
              treasuryAccountId: targetAccountId,
              note: 'وصول چک برگشتی',
            },
            {
              account: FixedAccount.CUSTOMERS,
              amount: -amount,
              customerId: cheque.customerId,
              note: 'وصول چک برگشتی',
            },
          ],
          note: `وصول مجدد چک ${cheque.number}`,
        });
        await tx.customerLedger.create({
          data: {
            customerId: cheque.customerId,
            type: 'RECEIPT',
            amount: -amount,
            note: `وصول مجدد چک ${cheque.number}`,
          },
        });
      } else if (!isReceivable) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${cheque.status}`,
          lines: [
            {
              account: FixedAccount.CHEQUES_PAYABLE,
              amount,
              note: 'تسویه چک پرداختی',
            },
            {
              account: counterAccount,
              amount: -amount,
              treasuryAccountId: targetAccountId,
              note: 'پرداخت چک',
            },
          ],
          note: `وصول چک پرداختی ${cheque.number}`,
        });
      }

      const transactionNumber = await this.nextTransactionNumber(tx);
      await tx.treasuryTransaction.create({
        data: {
          transactionNumber,
          type: isReceivable ? 'DEPOSIT' : 'WITHDRAWAL',
          ...(isReceivable
            ? { targetAccountId }
            : { sourceAccountId: targetAccountId }),
          amount,
          description: `وصول چک ${cheque.number} (${
            isReceivable ? 'دریافتی' : 'پرداختی'
          })`,
        },
      });

      return tx.cheque.update({
        where: { id },
        data: {
          status: ChequeStatus.CASHED,
          settledAt: dto?.clearDate ? new Date(dto.clearDate) : new Date(),
          targetAccountId,
        },
      });
    });
  }

  async bounceCheque(id: string, dto: BounceChequeDto) {
    const cheque = await this.prisma.cheque.findUnique({ where: { id } });
    if (!cheque) throw new NotFoundException('چک یافت نشد.');

    if (cheque.status === 'CASHED') {
      throw new BadRequestException('چک وصول‌شده نمی‌تواند برگشت بخورد.');
    }
    if (!['IN_HAND', 'DEPOSITED'].includes(cheque.status)) {
      throw new BadRequestException(
        'این چک در وضعیت فعلی قابل برگشت‌خوردن نیست.',
      );
    }

    // چکِ فروش: برگشت، بدهی مشتری را برمی‌گرداند و سند قرینه در فروش می‌خورد.
    if (this.isSalesLinked(cheque)) {
      return this.cheques.bounce(id, dto.bounceReason);
    }

    const amount = Math.round(Number(cheque.amount ?? 0));
    const isReceivable = cheque.chequeType !== 'PAYABLE';
    const counter =
      cheque.status === 'DEPOSITED' ? FixedAccount.BANK : FixedAccount.CHEQUES;

    return this.prisma.$transaction(async (tx) => {
      if (amount > 0) {
        if (isReceivable) {
          if (!cheque.customerId) {
            throw new BadRequestException(
              'چک به مشتری متصل نیست؛ امکان ثبت برگشت با سند وجود ندارد.',
            );
          }
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.TREASURY_CHEQUE,
            sourceId: id,
            idempotencyKey: `treasury-cheque-bounce:${id}`,
            lines: [
              {
                account: FixedAccount.CUSTOMERS,
                amount,
                customerId: cheque.customerId,
                note: `بدهی برگشتی چک ${cheque.number}`,
              },
              {
                account: counter,
                amount: -amount,
                treasuryAccountId: cheque.targetAccountId ?? undefined,
                note: 'چک برگشت خورد',
              },
            ],
            note: `برگشت چک ${cheque.number} — ${dto.bounceReason}`,
          });
          await tx.customerLedger.create({
            data: {
              customerId: cheque.customerId,
              type: 'CHEQUE_BOUNCED',
              amount,
              note: `چک ${cheque.number} برگشت خورد — ${dto.bounceReason}`,
            },
          });
        } else {
          // بازگشت تعهد چک پرداختی: اسناد پرداختنی بدهکار / بدهی تأمین‌کننده بستانکار.
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.TREASURY_CHEQUE,
            sourceId: id,
            idempotencyKey: `treasury-cheque-bounce:${id}`,
            lines: [
              {
                account: FixedAccount.CHEQUES_PAYABLE,
                amount,
                note: 'چک پرداختی برگشت خورد',
              },
              {
                account: FixedAccount.SUPPLIERS,
                amount: -amount,
                note: `بازگشت بدهی تأمین‌کننده — چک ${cheque.number}`,
              },
            ],
            note: `برگشت چک پرداختی ${cheque.number} — ${dto.bounceReason}`,
          });
        }
      }

      return tx.cheque.update({
        where: { id },
        data: {
          status: ChequeStatus.BOUNCED,
          bounceReason: dto.bounceReason,
          bouncedAt: dto.bouncedDate ? new Date(dto.bouncedDate) : new Date(),
        },
      });
    });
  }

  async endorseCheque(id: string, dto: EndorseChequeDto) {
    const cheque = await this.prisma.cheque.findUnique({ where: { id } });
    if (!cheque) throw new NotFoundException('چک یافت نشد.');

    if (this.isSalesLinked(cheque)) {
      throw new BadRequestException(
        'چک‌های ثبت‌شده از فروش در دفتر فروش مدیریت می‌شوند؛ خرج‌کردن به شخص ثالث برای آن‌ها فعلاً پشتیبانی نمی‌شود.',
      );
    }

    if (cheque.chequeType === 'PAYABLE') {
      throw new BadRequestException(
        'چک پرداختی قابل خرج‌کردن به شخص ثالث نیست.',
      );
    }

    if (cheque.status !== 'IN_HAND') {
      throw new BadRequestException(
        'تنها چک‌های موجود نزد صندوق قابل خرج‌کردن به غیر هستند.',
      );
    }

    if (!dto.supplierId) {
      throw new BadRequestException(
        'برای خرج‌کردن چک، تأمین‌کنندهٔ مقصد را انتخاب کنید.',
      );
    }
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: dto.supplierId },
      select: { id: true, name: true },
    });
    if (!supplier) throw new NotFoundException('تأمین‌کننده یافت نشد.');

    const amount = Math.round(Number(cheque.amount ?? 0));

    return this.prisma.$transaction(async (tx) => {
      if (amount > 0) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-endorse:${id}`,
          lines: [
            {
              account: FixedAccount.SUPPLIERS,
              amount,
              note: `تسویه با ${supplier.name} بابت چک ${cheque.number}`,
            },
            {
              account: FixedAccount.CHEQUES,
              amount: -amount,
              note: 'چک به شخص ثالث خرج شد',
            },
          ],
          note: `خرج چک ${cheque.number} به ${dto.endorsedTo}`,
        });
      }

      return tx.cheque.update({
        where: { id },
        data: {
          status: ChequeStatus.PASSED,
          endorsedTo: dto.endorsedTo,
          endorsedAt: dto.endorsedDate
            ? new Date(dto.endorsedDate)
            : new Date(),
          note: dto.note
            ? `${cheque.note || ''} | خرج شد به: ${dto.endorsedTo}`
            : cheque.note,
        },
      });
    });
  }

  async returnCheque(id: string) {
    const cheque = await this.prisma.cheque.findUnique({ where: { id } });
    if (!cheque) throw new NotFoundException('چک یافت نشد.');

    if (this.isSalesLinked(cheque)) {
      throw new BadRequestException(
        'چک‌های ثبت‌شده از فروش در دفتر فروش مدیریت می‌شوند؛ استرداد مستقیم از خزانه برای آن‌ها پشتیبانی نمی‌شود.',
      );
    }

    if (!['IN_HAND', 'DEPOSITED'].includes(cheque.status)) {
      throw new BadRequestException(
        'فقط چک موجود نزد صندوق یا سپرده‌شده قابل استرداد است.',
      );
    }

    const amount = Math.round(Number(cheque.amount ?? 0));
    const isReceivable = cheque.chequeType !== 'PAYABLE';
    const counter =
      cheque.status === 'DEPOSITED' ? FixedAccount.BANK : FixedAccount.CHEQUES;

    return this.prisma.$transaction(async (tx) => {
      if (amount > 0) {
        if (isReceivable) {
          if (!cheque.customerId) {
            throw new BadRequestException(
              'چک به مشتری متصل نیست؛ امکان ثبت استرداد با سند وجود ندارد.',
            );
          }
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.TREASURY_CHEQUE,
            sourceId: id,
            idempotencyKey: `treasury-cheque-return:${id}`,
            lines: [
              {
                account: FixedAccount.CUSTOMERS,
                amount,
                customerId: cheque.customerId,
                note: `بازگشت بدهی چک ${cheque.number}`,
              },
              {
                account: counter,
                amount: -amount,
                treasuryAccountId: cheque.targetAccountId ?? undefined,
                note: 'چک به مشتری مسترد شد',
              },
            ],
            note: `استرداد چک ${cheque.number}`,
          });
          await tx.customerLedger.create({
            data: {
              customerId: cheque.customerId,
              type: 'CHEQUE_BOUNCED',
              amount,
              note: `چک ${cheque.number} به مشتری مسترد شد`,
            },
          });
        } else {
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.TREASURY_CHEQUE,
            sourceId: id,
            idempotencyKey: `treasury-cheque-return:${id}`,
            lines: [
              {
                account: FixedAccount.CHEQUES_PAYABLE,
                amount,
                note: 'چک پرداختی مسترد شد',
              },
              {
                account: FixedAccount.SUPPLIERS,
                amount: -amount,
                note: `بازگشت بدهی تأمین‌کننده — چک ${cheque.number}`,
              },
            ],
            note: `استرداد چک پرداختی ${cheque.number}`,
          });
        }
      }

      return tx.cheque.update({
        where: { id },
        data: {
          status: ChequeStatus.RETURNED,
        },
      });
    });
  }

  /** شمارهٔ یکتای تراکنش از سکانس دیتابیس (بدون تداخل همزمانی). */
  private async nextTransactionNumber(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const rows = await tx.$queryRaw<Array<{ nextval: bigint }>>`
      SELECT nextval('treasury_transaction_seq') AS nextval
    `;
    const seq = Number(rows[0]?.nextval ?? 0);
    return `TR-${getYear(new Date())}-${String(seq).padStart(4, '0')}`;
  }

  // ───────────────────────── انتقالات بین‌حسابی خزانه‌داری ─────────────────────────
  async transferFunds(dto: TransferFundsDto) {
    if (dto.sourceAccountId === dto.targetAccountId) {
      throw new BadRequestException('حساب مبدا و مقصد نمی‌تواند یکسان باشد.');
    }

    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('مبلغ انتقال باید بزرگ‌تر از صفر باشد.');
    }

    return this.prisma.$transaction(async (tx) => {
      const [source, target] = await Promise.all([
        tx.treasuryAccount.findUnique({ where: { id: dto.sourceAccountId } }),
        tx.treasuryAccount.findUnique({ where: { id: dto.targetAccountId } }),
      ]);
      if (!source) throw new NotFoundException('حساب مبدا یافت نشد.');
      if (!target) throw new NotFoundException('حساب مقصد یافت نشد.');
      if (!source.isActive || !target.isActive) {
        throw new BadRequestException('حساب مبدا یا مقصد غیرفعال است.');
      }

      // کسر شرطی؛ اگر موجودی کافی نباشد هیچ تغییری انجام نمی‌شود.
      const debited = await tx.treasuryAccount.updateMany({
        where: { id: dto.sourceAccountId, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (debited.count === 0) {
        throw new BadRequestException(
          'موجودی حساب مبدا برای این انتقال کافی نیست.',
        );
      }

      await tx.treasuryAccount.update({
        where: { id: dto.targetAccountId },
        data: { balance: { increment: amount } },
      });

      const transactionNumber = await this.nextTransactionNumber(tx);
      const transaction = await tx.treasuryTransaction.create({
        data: {
          transactionNumber,
          type: 'TRANSFER',
          sourceAccountId: dto.sourceAccountId,
          targetAccountId: dto.targetAccountId,
          amount,
          trackingCode: dto.trackingCode,
          description: dto.description,
        },
      });

      // انتقال همیشه سند می‌گیرد: حتی بین دو بانک، برای تطبیق موجودیِ همان
      // حساب‌ها به تفصیلِ `treasuryAccountId` نیاز است (جمع CASH/BANK تغییر نمی‌کند).
      const sourceLedger = this.ledgerAccountOf(source.type);
      const targetLedger = this.ledgerAccountOf(target.type);
      const voucherAmount = Math.round(amount);
      if (voucherAmount > 0) {
        const voucher = await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_TRANSFER,
          sourceId: transaction.id,
          idempotencyKey: `treasury-transfer:${transaction.id}`,
          lines: [
            {
              account: targetLedger,
              amount: voucherAmount,
              treasuryAccountId: target.id,
              note: `انتقال وجه به ${target.name}`,
            },
            {
              account: sourceLedger,
              amount: -voucherAmount,
              treasuryAccountId: source.id,
              note: `انتقال وجه از ${source.name}`,
            },
          ],
          note: dto.description,
        });

        await tx.treasuryTransaction.update({
          where: { id: transaction.id },
          data: { voucherId: voucher.id },
        });
        return { ...transaction, voucherId: voucher.id };
      }

      return transaction;
    });
  }

  async getTransactions(limit = 30) {
    return this.prisma.treasuryTransaction.findMany({
      orderBy: { transactionDate: 'desc' },
      take: limit,
      include: {
        sourceAccount: { select: { name: true, type: true } },
        targetAccount: { select: { name: true, type: true } },
      },
    });
  }
}
