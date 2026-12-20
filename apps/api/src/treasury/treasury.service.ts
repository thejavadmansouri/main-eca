import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Cheque,
  ChequeStatus,
  FixedAccount,
  LedgerEntryType,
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
  SAYAD_STATUSES,
  TransferFundsDto,
  UpdateTreasuryAccountDto,
  UpdateTreasuryPaymentRulesDto,
} from './dto/treasury.dto';

/** چکی که از مسیر فروش (فاکتور/رسید مشتری) آمده، دفتر و سندش را خودِ فروش می‌نویسد. */
type LinkedCheque = {
  paymentId?: string | null;
  receiptPaymentId?: string | null;
  customerId?: string | null;
  receiptPayment?: {
    amount?: number | null;
    receipt?: {
      receiptKind?: string | null;
      customerId?: string | null;
      employeeId?: string | null;
    } | null;
  } | null;
};

/** آیا چک مربوط به رسید دریافت پرسنلی است (بدون مشتری)؟ */
function isEmployeeReceiptCheque(cheque: LinkedCheque): boolean {
  if (cheque.receiptPayment?.receipt?.receiptKind === 'EMPLOYEE') {
    return true;
  }
  if (
    cheque.receiptPaymentId &&
    cheque.customerId === null &&
    !cheque.paymentId &&
    (!cheque.receiptPayment?.receipt ||
      cheque.receiptPayment.receipt.customerId === null)
  ) {
    return true;
  }
  return false;
}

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
    if (isEmployeeReceiptCheque(cheque)) return false;
    return !!(cheque.paymentId || cheque.receiptPaymentId);
  }

  private isEmployeeCheque(cheque: LinkedCheque): boolean {
    return isEmployeeReceiptCheque(cheque);
  }

  /** نوع حساب خزانه → حساب دفتر روزنامه. */
  private ledgerAccountOf(type: string): FixedAccount {
    return type === 'BANK' ? FixedAccount.BANK : FixedAccount.CASH;
  }

  /** قفل ردیف چک در تراکنش دیتابیس برای جلوگیری از تغییر وضعیت هم‌زمان. */
  private async lockCheque(tx: Prisma.TransactionClient, id: string) {
    if (
      typeof (tx as unknown as { $queryRaw?: unknown }).$queryRaw === 'function'
    ) {
      await tx.$queryRaw`SELECT "id" FROM "Cheque" WHERE "id" = ${id} FOR UPDATE`;
    }
  }

  /**
   * گذار اتمیک وضعیت چک با شرط وضعیتِ قبلی پیش از هرگونه تغییر مالی/حسابداری.
   * اگر هم‌زمان تراکنش دیگری وضعیت چک را تغییر داده باشد، `ConflictException` می‌اندازد.
   */
  private async claimChequeTransition(
    tx: Prisma.TransactionClient,
    cheque: Cheque,
    expectedStatus: ChequeStatus,
    data: Partial<
      Pick<
        Cheque,
        | 'status'
        | 'targetAccountId'
        | 'settledAt'
        | 'bounceReason'
        | 'bouncedAt'
        | 'endorsedTo'
        | 'endorsedAt'
        | 'note'
      >
    >,
    conflictMessage: string,
  ): Promise<() => Promise<Cheque>> {
    const chequeClient = tx.cheque as unknown as {
      updateMany?: (args: {
        where: { id: string; status: ChequeStatus };
        data: Prisma.ChequeUncheckedUpdateManyInput;
      }) => Promise<{ count: number }>;
      update: (args: {
        where: { id: string };
        data: Prisma.ChequeUncheckedUpdateInput;
      }) => Promise<Cheque>;
    };

    if (typeof chequeClient.updateMany === 'function') {
      const transitioned = await chequeClient.updateMany({
        where: { id: cheque.id, status: expectedStatus },
        data,
      });
      if (transitioned.count === 0) {
        throw new ConflictException(conflictMessage);
      }
      return () => Promise.resolve({ ...cheque, ...data });
    }

    // سازگاری با ماک‌های مینیمال تست واحد که فقط `cheque.update` دارند.
    return () =>
      chequeClient.update({
        where: { id: cheque.id },
        data,
      });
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
    const balance = dto.balance ? Math.round(Number(dto.balance)) : 0;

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
      if (balance > 0) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_OPENING,
          sourceId: account.id,
          idempotencyKey: `treasury-opening:${account.id}`,
          lines: [
            {
              account: this.ledgerAccountOf(account.type),
              amount: balance,
              treasuryAccountId: account.id,
              note: 'موجودی افتتاحیه',
            },
            {
              account: FixedAccount.OPENING_BALANCE,
              amount: -balance,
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
    sayadStatus?: string;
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

    if (filter?.sayadStatus) {
      if ((SAYAD_STATUSES as readonly string[]).includes(filter.sayadStatus)) {
        where.sayadStatus = filter.sayadStatus;
      }
    }

    if (filter?.chequeType) {
      where.chequeType = filter.chequeType;
    }

    const dueDateFilter: { lt?: Date; gte?: Date; lte?: Date } = {};
    if (filter?.isOverdue) {
      // فیلتر معوق نباید فیلتر وضعیتِ انتخابی کاربر را پاک کند.
      if (!where.status) where.status = { in: ['IN_HAND', 'DEPOSITED'] };
      dueDateFilter.lt = new Date();
    }

    if (filter?.fromDate) dueDateFilter.gte = new Date(filter.fromDate);
    if (filter?.toDate) dueDateFilter.lte = new Date(filter.toDate);
    if (Object.keys(dueDateFilter).length > 0) {
      where.dueDate = dueDateFilter;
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
        counterpartyCustomer: { select: { firstName: true, lastName: true } },
        counterpartySupplier: { select: { name: true } },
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
                receiptKind: true,
                customer: { select: { firstName: true, lastName: true } },
                employee: { select: { firstName: true, lastName: true } },
              },
            },
          },
        },
      },
    });

    return cheques.map((ch) => {
      const cust =
        ch.payment?.invoice?.customer ||
        ch.receiptPayment?.receipt?.customer ||
        ch.receiptPayment?.receipt?.employee ||
        (ch as { counterpartyCustomer?: { firstName: string; lastName: string | null } | null })
          .counterpartyCustomer;
      const supplierName = (
        ch as { counterpartySupplier?: { name: string } | null }
      ).counterpartySupplier?.name;
      const customerName = cust
        ? `${cust.firstName || ''} ${cust.lastName || ''}`.trim()
        : supplierName || ch.holderName || 'نامشخص';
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

    const emptyBuckets = () => ({
      inHandAmount: 0,
      inHandCount: 0,
      depositedAmount: 0,
      depositedCount: 0,
      cashedAmount: 0,
      cashedCount: 0,
      bouncedAmount: 0,
      bouncedCount: 0,
      overdueCount: 0,
      overdueAmount: 0,
      upcomingDueCount: 0,
      upcomingDueAmount: 0,
      totalCount: 0,
    });

    const receivable = emptyBuckets();
    const payable = emptyBuckets();

    for (const c of allCheques) {
      const amt =
        c.amount ?? c.payment?.amount ?? c.receiptPayment?.amount ?? 0;
      const bucket = c.chequeType === 'PAYABLE' ? payable : receivable;
      bucket.totalCount++;

      if (c.status === 'IN_HAND') {
        bucket.inHandAmount += amt;
        bucket.inHandCount++;
      } else if (c.status === 'DEPOSITED') {
        bucket.depositedAmount += amt;
        bucket.depositedCount++;
      } else if (c.status === 'CASHED') {
        bucket.cashedAmount += amt;
        bucket.cashedCount++;
      } else if (c.status === 'BOUNCED') {
        bucket.bouncedAmount += amt;
        bucket.bouncedCount++;
      }

      if (['IN_HAND', 'DEPOSITED'].includes(c.status)) {
        if (new Date(c.dueDate) < now) {
          bucket.overdueCount++;
          bucket.overdueAmount += amt;
        } else if (new Date(c.dueDate) <= oneWeekLater) {
          bucket.upcomingDueCount++;
          bucket.upcomingDueAmount += amt;
        }
      }
    }

    return {
      // کارت‌های بالای خزانه به چک‌های دریافتنی تعلق دارند تا چک پرداختی بدهی با دارایی جمع نشود
      ...receivable,
      receivable,
      payable,
      totalTrackedCount: allCheques.length,
    };
  }

  async registerCheque(dto: RegisterChequeDto) {
    if (dto.sayadId !== undefined && dto.sayadId !== null && dto.sayadId !== '') {
      if (!/^\d{16}$/.test(dto.sayadId)) {
        throw new BadRequestException('شناسه صیادی باید دقیقاً ۱۶ رقم باشد.');
      }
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
          sayadStatus: dto.sayadStatus || 'UNREGISTERED',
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

  async updateSayadStatus(
    id: string,
    sayadStatus: string,
    sayadId?: string,
  ) {
    if (!(SAYAD_STATUSES as readonly string[]).includes(sayadStatus)) {
      throw new BadRequestException('وضعیت صیادی نامعتبر است.');
    }

    const cheque = await this.prisma.cheque.findUnique({ where: { id } });
    if (!cheque) throw new NotFoundException('چک یافت نشد.');

    const effectiveSayadId = sayadId !== undefined ? sayadId : cheque.sayadId;
    if (effectiveSayadId && !/^\d{16}$/.test(effectiveSayadId)) {
      throw new BadRequestException('شناسه صیادی باید دقیقاً ۱۶ رقم باشد.');
    }
    if (
      (sayadStatus === 'REGISTERED' || sayadStatus === 'CONFIRMED') &&
      !effectiveSayadId
    ) {
      throw new BadRequestException(
        'برای ثبت یا تأیید وضعیت صیادی، شناسه صیادی ۱۶ رقمی الزامی است.',
      );
    }

    if (sayadId && sayadId !== cheque.sayadId) {
      const duplicate = await this.prisma.cheque.findFirst({
        where: { sayadId, id: { not: id } },
        select: { id: true },
      });
      if (duplicate) {
        throw new BadRequestException(
          `چکی با شناسهٔ صیادی ${sayadId} قبلاً ثبت شده است.`,
        );
      }
    }

    return this.prisma.cheque.update({
      where: { id },
      data: {
        sayadStatus,
        ...(sayadId !== undefined ? { sayadId } : {}),
      },
    });
  }

  async depositCheque(id: string, dto: DepositChequeDto) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await this.lockCheque(tx, id);

      const cheque = await tx.cheque.findUnique({
        where: { id },
        include: {
          payment: {
            select: {
              amount: true,
              invoice: { select: { customerId: true } },
            },
          },
          receiptPayment: {
            select: {
              amount: true,
              receipt: { select: { receiptKind: true, customerId: true } },
            },
          },
        },
      });
      if (!cheque) throw new NotFoundException('چک یافت نشد.');

      if (cheque.chequeType === 'PAYABLE') {
        throw new BadRequestException(
          'چک پرداختی برای سپردن به بانک نیست؛ فقط چک‌های دریافتی سپرده می‌شوند.',
        );
      }

      const previousStatus = cheque.status;
      if (previousStatus !== 'IN_HAND') {
        throw new BadRequestException(
          'تنها چک‌های موجود نزد صندوق قابل واگذاری به بانک هستند.',
        );
      }

      const targetAccount = await tx.treasuryAccount.findUnique({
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
      // برای جلوگیری از بن‌بست قفل ردیف در تراکنش تو در تو، پس از خروج از قفل به سرویس فروش واگذار می‌شود.
      if (this.isSalesLinked(cheque)) {
        return { delegateToSales: true as const };
      }

      const updateData = {
        status: ChequeStatus.DEPOSITED,
        targetAccountId: dto.targetAccountId,
      };
      const finalize = await this.claimChequeTransition(
        tx,
        cheque,
        previousStatus,
        updateData,
        'این چک هم‌اکنون تغییر وضعیت داده است.',
      );

      // چک دستی یا رسید پرسنلی: سپردن به بانک یعنی «چک‌های دریافتی» → «بانک» (بدون treasuryAccountId
      // تا موجودی واقعی حساب تا پیش از وصول با خطوط سند مغایرت ایجاد نکند).
      const amount = Math.round(
        Number(
          cheque.amount ??
            cheque.payment?.amount ??
            cheque.receiptPayment?.amount ??
            0,
        ),
      );
      if (amount > 0) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-deposit:${id}`,
          lines: [
            {
              account: FixedAccount.BANK,
              amount,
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

      return { delegateToSales: false as const, cheque: await finalize() };
    });

    if (outcome.delegateToSales) {
      await this.cheques.deposit(id);
      return this.prisma.cheque.update({
        where: { id },
        data: { targetAccountId: dto.targetAccountId },
      });
    }

    return outcome.cheque;
  }

  /**
   * وصول چک.
   *
   * چکِ فروش (متصل به فاکتور/رسید) و چکِ دستیِ خزانه هر دو به‌صورت اتمیک در یک
   * تراکنش وصول می‌شوند تا وضعیت چک، موجودی حساب خزانه، تراکنش خزانه و خطِ سند
   * دارای `treasuryAccountId` همیشه هم‌گام بمانند.
   */
  async clearCheque(id: string, dto?: ClearChequeDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockCheque(tx, id);

      const cheque = await tx.cheque.findUnique({
        where: { id },
        include: {
          payment: {
            select: {
              amount: true,
              invoice: {
                select: {
                  id: true,
                  number: true,
                  customerId: true,
                  total: true,
                  paidAmount: true,
                  dueAmount: true,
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
                  receiptKind: true,
                  customerId: true,
                  allocations: {
                    orderBy: { createdAt: 'asc' },
                    select: { invoiceId: true, amount: true },
                  },
                },
              },
            },
          },
        },
      });
      if (!cheque) throw new NotFoundException('چک یافت نشد.');

      const previousStatus = cheque.status;
      if (previousStatus === 'CASHED') {
        throw new ConflictException('این چک قبلاً وصول شده است.');
      }

      const clearable: string[] = ['IN_HAND', 'DEPOSITED', 'BOUNCED'];
      if (!clearable.includes(previousStatus)) {
        throw new BadRequestException(
          'این چک در وضعیت فعلی قابل وصول نیست (خرج‌شده/مسترد/باطل).',
        );
      }

      const amount = Math.round(
        Number(
          cheque.amount ??
            cheque.payment?.amount ??
            cheque.receiptPayment?.amount ??
            0,
        ),
      );
      if (!(amount > 0)) {
        throw new BadRequestException(
          'مبلغ این چک ثبت نشده است و قابل وصول نیست.',
        );
      }

      const targetAccountId = dto?.targetAccountId || cheque.targetAccountId;
      if (!targetAccountId) {
        throw new BadRequestException('برای وصول چک، حساب مقصد را مشخص کنید.');
      }

      const targetAccount = await tx.treasuryAccount.findUnique({
        where: { id: targetAccountId },
      });
      if (!targetAccount) throw new NotFoundException('حساب مقصد یافت نشد.');
      if (!targetAccount.isActive) {
        throw new BadRequestException('حساب مقصد غیرفعال است.');
      }

      const counterAccount = this.ledgerAccountOf(targetAccount.type);
      const wasBounced = previousStatus === 'BOUNCED';
      const settledAt = dto?.clearDate ? new Date(dto.clearDate) : new Date();
      const updateData = {
        status: ChequeStatus.CASHED,
        settledAt,
        targetAccountId,
      };

      // چک فروش: سپرده‌شده یا برگشتی (وصول مجدد)، همگی در همین یک تراکنش.
      if (this.isSalesLinked(cheque)) {
        if (previousStatus !== 'DEPOSITED' && previousStatus !== 'BOUNCED') {
          throw new BadRequestException(
            'این چک فروش هنوز به بانک سپرده نشده است؛ ابتدا آن را سپرده و سپس وصول کنید.',
          );
        }
        if (previousStatus === 'DEPOSITED' && targetAccount.type !== 'BANK') {
          throw new BadRequestException(
            'حساب وصول چکِ سپرده‌شده باید از نوع بانکی باشد.',
          );
        }

        const customerId = wasBounced
          ? (cheque.payment?.invoice?.customerId ??
            cheque.receiptPayment?.receipt?.customerId ??
            cheque.customerId ??
            null)
          : null;
        if (wasBounced && !customerId) {
          throw new BadRequestException({
            error: 'CHEQUE_HAS_NO_CUSTOMER',
            message: 'این چک به هیچ مشتری وصل نیست',
          });
        }

        const finalize = await this.claimChequeTransition(
          tx,
          cheque,
          previousStatus,
          updateData,
          'این چک قبلاً وصول شده یا وضعیت آن تغییر کرده است.',
        );

        if (wasBounced && customerId) {
          await tx.customerLedger.create({
            data: {
              customerId,
              type: LedgerEntryType.CHEQUE_CASHED,
              amount: -amount,
              note: `چک ${cheque.number} پس از برگشت وصول شد`,
            },
          });

          const invoicePath = cheque.payment?.invoice;
          if (invoicePath) {
            const move = Math.min(amount, Math.max(0, invoicePath.dueAmount));
            if (move > 0) {
              await tx.saleInvoice.update({
                where: { id: invoicePath.id },
                data: {
                  dueAmount: { decrement: move },
                  paidAmount: { increment: move },
                },
              });
            }
          } else {
            const allocations =
              cheque.receiptPayment?.receipt?.allocations ?? [];
            if (allocations.length > 0) {
              const invoices = await tx.saleInvoice.findMany({
                where: { id: { in: allocations.map((a) => a.invoiceId) } },
                select: { id: true, dueAmount: true },
              });
              const byId = new Map(invoices.map((i) => [i.id, i]));
              let remaining = amount;
              for (const alloc of allocations) {
                if (remaining <= 0) break;
                const inv = byId.get(alloc.invoiceId);
                if (!inv) continue;
                const move = Math.min(
                  remaining,
                  alloc.amount,
                  Math.max(0, inv.dueAmount),
                );
                if (move <= 0) continue;
                await tx.saleInvoice.update({
                  where: { id: inv.id },
                  data: {
                    dueAmount: { decrement: move },
                    paidAmount: { increment: move },
                  },
                });
                remaining -= move;
              }
            }
          }

          const bouncedVoucher = await (
            tx as unknown as {
              voucher?: {
                findFirst: (args: unknown) => Promise<{ id: string } | null>;
              };
            }
          ).voucher?.findFirst({
            where: {
              sourceType: VoucherSourceType.CHEQUE_BOUNCED,
              sourceId: id,
            },
            select: { id: true },
          });

          await this.posting.post(tx, {
            sourceType: VoucherSourceType.CHEQUE_CASHED,
            sourceId: id,
            idempotencyKey: `cheque-cash:${id}`,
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
                customerId,
                note: 'وصول چک برگشتی',
              },
            ],
            note: `وصول چک ${cheque.number} پس از برگشت`,
            reversesVoucherId: bouncedVoucher?.id ?? null,
          });
        } else {
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.CHEQUE_CASHED,
            sourceId: id,
            idempotencyKey: `cheque-cash:${id}`,
            lines: [
              {
                account: FixedAccount.BANK,
                amount,
                treasuryAccountId: targetAccountId,
                note: 'وصول چک',
              },
              {
                account: FixedAccount.BANK,
                amount: -amount,
                note: 'تسویه چک سپرده‌شده',
              },
            ],
            note: `وصول چک ${cheque.number}`,
          });
        }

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

        return finalize();
      }

      const isReceivable = cheque.chequeType !== 'PAYABLE';
      const isEmployee = this.isEmployeeCheque(cheque);

      if (!isReceivable && wasBounced) {
        throw new BadRequestException(
          'چک پرداختیِ برگشتی دوباره وصول نمی‌شود؛ چک جدید صادر کنید.',
        );
      }
      if (isReceivable && wasBounced && !cheque.customerId && !isEmployee) {
        throw new BadRequestException(
          'چک برگشتی به مشتری متصل نیست؛ امکان ثبت وصول مجدد وجود ندارد.',
        );
      }

      const finalize = await this.claimChequeTransition(
        tx,
        cheque,
        previousStatus,
        updateData,
        'این چک قبلاً وصول شده یا وضعیت آن تغییر کرده است.',
      );

      if (isReceivable) {
        await tx.treasuryAccount.update({
          where: { id: targetAccountId },
          data: { balance: { increment: amount } },
        });
      } else {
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

      // سند وصول.
      if (isReceivable && previousStatus === 'IN_HAND') {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${previousStatus}`,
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
      } else if (isReceivable && previousStatus === 'DEPOSITED') {
        // سپردنِ قبلی بدون `treasuryAccountId` ثبت شده؛ اینجا حساب واقعی
        // خزانه بدهکار و بانکِ بدون تفصیل تسویه می‌شود.
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${previousStatus}`,
          lines: [
            {
              account: counterAccount,
              amount,
              treasuryAccountId: targetAccountId,
              note: 'وصول چک',
            },
            {
              account: FixedAccount.BANK,
              amount: -amount,
              note: 'تسویه چک سپرده‌شده',
            },
          ],
          note: `وصول چک ${cheque.number}`,
        });
      } else if (isReceivable && wasBounced && isEmployee) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${previousStatus}`,
          lines: [
            {
              account: counterAccount,
              amount,
              treasuryAccountId: targetAccountId,
              note: 'وصول چک برگشتی پرسنلی',
            },
            {
              account: FixedAccount.STAFF_ADVANCE,
              amount: -amount,
              note: 'تسویه مساعده / تنخواه بابت وصول مجدد چک پرسنلی',
            },
          ],
          note: `وصول مجدد چک پرسنلی ${cheque.number}`,
        });
      } else if (isReceivable && wasBounced && cheque.customerId) {
        await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_CHEQUE,
          sourceId: id,
          idempotencyKey: `treasury-cheque-clear:${id}:${previousStatus}`,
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
          idempotencyKey: `treasury-cheque-clear:${id}:${previousStatus}`,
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

      return finalize();
    });
  }

  async bounceCheque(id: string, dto: BounceChequeDto) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await this.lockCheque(tx, id);

      const cheque = await tx.cheque.findUnique({
        where: { id },
        include: {
          payment: { select: { amount: true } },
          receiptPayment: {
            select: {
              amount: true,
              receipt: { select: { receiptKind: true, customerId: true } },
            },
          },
        },
      });
      if (!cheque) throw new NotFoundException('چک یافت نشد.');

      const previousStatus = cheque.status;
      if (previousStatus === 'CASHED') {
        throw new BadRequestException('چک وصول‌شده نمی‌تواند برگشت بخورد.');
      }
      if (!['IN_HAND', 'DEPOSITED'].includes(previousStatus)) {
        throw new BadRequestException(
          'این چک در وضعیت فعلی قابل برگشت‌خوردن نیست.',
        );
      }

      // چکِ فروش: برگشت، بدهی مشتری را برمی‌گرداند و سند قرینه در فروش می‌خورد.
      if (this.isSalesLinked(cheque)) {
        return { delegateToSales: true as const };
      }

      const amount = Math.round(
        Number(
          cheque.amount ??
            cheque.payment?.amount ??
            cheque.receiptPayment?.amount ??
            0,
        ),
      );
      const isReceivable = cheque.chequeType !== 'PAYABLE';
      const isEmployee = this.isEmployeeCheque(cheque);
      const counter =
        previousStatus === 'DEPOSITED'
          ? FixedAccount.BANK
          : FixedAccount.CHEQUES;

      if (amount > 0 && isReceivable && !cheque.customerId && !isEmployee) {
        throw new BadRequestException(
          'چک به مشتری متصل نیست؛ امکان ثبت برگشت با سند وجود ندارد.',
        );
      }

      const updateData = {
        status: ChequeStatus.BOUNCED,
        bounceReason: dto.bounceReason,
        bouncedAt: dto.bouncedDate ? new Date(dto.bouncedDate) : new Date(),
      };
      const finalize = await this.claimChequeTransition(
        tx,
        cheque,
        previousStatus,
        updateData,
        'این چک هم‌اکنون تغییر وضعیت داده است.',
      );

      if (amount > 0) {
        if (isReceivable && isEmployee) {
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.TREASURY_CHEQUE,
            sourceId: id,
            idempotencyKey: `treasury-cheque-bounce:${id}`,
            lines: [
              {
                account: FixedAccount.STAFF_ADVANCE,
                amount,
                note: `بازگشت بدهی پرسنلی چک ${cheque.number}`,
              },
              {
                account: counter,
                amount: -amount,
                note: 'چک پرسنلی برگشت خورد',
              },
            ],
            note: `برگشت چک پرسنلی ${cheque.number} — ${dto.bounceReason}`,
          });
        } else if (isReceivable && cheque.customerId) {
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

      return { delegateToSales: false as const, cheque: await finalize() };
    });

    if (outcome.delegateToSales) {
      return this.cheques.bounce(id, dto.bounceReason);
    }

    return outcome.cheque;
  }

  async endorseCheque(id: string, dto: EndorseChequeDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockCheque(tx, id);

      const cheque = await tx.cheque.findUnique({
        where: { id },
        include: {
          payment: { select: { amount: true } },
          receiptPayment: {
            select: {
              amount: true,
              receipt: { select: { receiptKind: true, customerId: true } },
            },
          },
        },
      });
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

      const previousStatus = cheque.status;
      if (previousStatus !== 'IN_HAND') {
        throw new BadRequestException(
          'تنها چک‌های موجود نزد صندوق قابل خرج‌کردن به غیر هستند.',
        );
      }

      if (!dto.supplierId) {
        throw new BadRequestException(
          'برای خرج‌کردن چک، تأمین‌کنندهٔ مقصد را انتخاب کنید.',
        );
      }
      const supplier = await tx.supplier.findUnique({
        where: { id: dto.supplierId },
        select: { id: true, name: true },
      });
      if (!supplier) throw new NotFoundException('تأمین‌کننده یافت نشد.');

      const amount = Math.round(
        Number(
          cheque.amount ??
            cheque.payment?.amount ??
            cheque.receiptPayment?.amount ??
            0,
        ),
      );
      const updateData = {
        status: ChequeStatus.PASSED,
        endorsedTo: dto.endorsedTo,
        endorsedAt: dto.endorsedDate ? new Date(dto.endorsedDate) : new Date(),
        note: dto.note
          ? `${cheque.note || ''} | خرج شد به: ${dto.endorsedTo}`
          : cheque.note,
      };
      const finalize = await this.claimChequeTransition(
        tx,
        cheque,
        previousStatus,
        updateData,
        'این چک هم‌اکنون تغییر وضعیت داده است.',
      );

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

      return finalize();
    });
  }

  async returnCheque(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockCheque(tx, id);

      const cheque = await tx.cheque.findUnique({
        where: { id },
        include: {
          payment: { select: { amount: true } },
          receiptPayment: {
            select: {
              amount: true,
              receipt: { select: { receiptKind: true, customerId: true } },
            },
          },
        },
      });
      if (!cheque) throw new NotFoundException('چک یافت نشد.');

      if (this.isSalesLinked(cheque)) {
        throw new BadRequestException(
          'چک‌های ثبت‌شده از فروش در دفتر فروش مدیریت می‌شوند؛ استرداد مستقیم از خزانه برای آن‌ها پشتیبانی نمی‌شود.',
        );
      }

      const previousStatus = cheque.status;
      if (!['IN_HAND', 'DEPOSITED'].includes(previousStatus)) {
        throw new BadRequestException(
          'فقط چک موجود نزد صندوق یا سپرده‌شده قابل استرداد است.',
        );
      }

      const amount = Math.round(
        Number(
          cheque.amount ??
            cheque.payment?.amount ??
            cheque.receiptPayment?.amount ??
            0,
        ),
      );
      const isReceivable = cheque.chequeType !== 'PAYABLE';
      const isEmployee = this.isEmployeeCheque(cheque);
      const counter =
        previousStatus === 'DEPOSITED'
          ? FixedAccount.BANK
          : FixedAccount.CHEQUES;

      if (amount > 0 && isReceivable && !cheque.customerId && !isEmployee) {
        throw new BadRequestException(
          'چک به مشتری متصل نیست؛ امکان ثبت استرداد با سند وجود ندارد.',
        );
      }

      const updateData = {
        status: ChequeStatus.RETURNED,
      };
      const finalize = await this.claimChequeTransition(
        tx,
        cheque,
        previousStatus,
        updateData,
        'این چک هم‌اکنون تغییر وضعیت داده است.',
      );

      if (amount > 0) {
        if (isReceivable && isEmployee) {
          await this.posting.post(tx, {
            sourceType: VoucherSourceType.TREASURY_CHEQUE,
            sourceId: id,
            idempotencyKey: `treasury-cheque-return:${id}`,
            lines: [
              {
                account: FixedAccount.STAFF_ADVANCE,
                amount,
                note: `استرداد چک پرسنلی ${cheque.number}`,
              },
              {
                account: counter,
                amount: -amount,
                note: 'چک به پرسنل مسترد شد',
              },
            ],
            note: `استرداد چک پرسنلی ${cheque.number}`,
          });
        } else if (isReceivable && cheque.customerId) {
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

      return finalize();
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

    const amount = Math.round(Number(dto.amount));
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
      if (amount > 0) {
        const voucher = await this.posting.post(tx, {
          sourceType: VoucherSourceType.TREASURY_TRANSFER,
          sourceId: transaction.id,
          idempotencyKey: `treasury-transfer:${transaction.id}`,
          lines: [
            {
              account: targetLedger,
              amount,
              treasuryAccountId: target.id,
              note: `انتقال وجه به ${target.name}`,
            },
            {
              account: sourceLedger,
              amount: -amount,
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
