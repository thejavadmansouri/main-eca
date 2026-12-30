import { Injectable } from '@nestjs/common';
import {
  ChequeStatus,
  FixedAccount,
  InvoiceStatus,
  LedgerEntryType,
  PaymentMethod,
  PurchaseStatus,
  VoucherSourceType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { ACCOUNT_LABELS, SOURCE_LABELS } from './labels';

/** تلرانسِ ریال — اعدادِ صحیحِ ریال داخل float8 دقیق‌اند، ولی جمعِ دورِ سنگین ممکن است گرد بخورد. */
const EPS = 0.5;

/** تاریخ نقطه شروع پاکِ صدور سند برای قرارداد پروژه و اسناد خزانه. */
export const PROJECT_CONTRACT_VOUCHER_CUTOVER = new Date(
  process.env.PROJECT_CONTRACT_VOUCHER_CUTOVER || '2026-12-03T21:00:00.000Z',
);
export const TREASURY_VOUCHER_CUTOVER = new Date(
  process.env.TREASURY_VOUCHER_CUTOVER || '2026-12-03T20:00:00.000Z',
);

/**
 * ردیفِ یک حساب در گزارشِ تطبیق.
 *
 * `kind`:
 *   - `operational` — مانده‌ی سند با یک «مدلِ عملیاتی» واقعی مقایسه می‌شود
 *     (دفترِ مشتری، فاکتورهای خرید، وضعیتِ چک‌ها، اسنادِ فروش…). صفرِ اختلاف
 *     شرطِ سبزبودن است.
 *   - `informational` — حسابِ جریان/داخلیِ سند (صندوق، بانک، بهای تمام‌شده…)
 *     مدلِ عملیاتیِ مستقل ندارد؛ فقط مانده‌ی سند گزارش می‌شود و در «سبز/قرمز»
 *     نقشی ندارد.
 */
export interface AccountBalanceRow {
  account: FixedAccount;
  label: string;
  kind: 'operational' | 'informational';
  fromVouchers: number;
  /** مانده‌ی مشتق‌شده از مدلِ عملیاتی — برای informational صفر/null. */
  fromOperations: number | null;
  difference: number | null;
  note: string | null;
}

export interface CustomerBalanceRow {
  customerId: string;
  fromVouchers: number;
  fromOperations: number;
  difference: number;
}

export interface CoverageRow {
  sourceType: VoucherSourceType;
  label: string;
  /** چند سندِ عملیاتی باید سندِ مالی داشته باشند. */
  documents: number;
  /** چند سندِ مالی واقعاً ثبت شده. */
  vouchers: number;
  missing?: number;
  duplicates?: number;
  orphans?: number;
  ok: boolean;
}

export interface TreasuryAccountBalanceRow {
  id: string;
  name: string;
  type: string;
  fromVouchers: number;
  fromOperations: number;
  difference: number;
}

export interface ReconciliationReport {
  ok: boolean;
  generatedAt: Date;
  journal: {
    /** کلِ سندهای مالی ثبت‌شده. */
    vouchers: number;
    /** سندهایی که جمعِ خطوطشان صفر نیست — هرگز نباید باشد. */
    unbalanced: number;
  };
  accounts: AccountBalanceRow[];
  customers: CustomerBalanceRow[];
  /** مغایرت موجودی هر حساب خزانه با خطوط سندِ متصل به همان حساب. */
  treasuryAccounts: TreasuryAccountBalanceRow[];
  coverage: CoverageRow[];
}

/**
 * تستِ تطبیقِ سندری — «سندها با واقعیت می‌خوانند یا نه».
 *
 * دو ستونِ مستقل از دو منبعِ جدا می‌آیند:
 *   - «از سندها» = جمعِ مبلغِ خطوطِ VoucherLine به تفکیکِ هر حسابِ ثابت.
 *   - «از مدلِ عملیاتی» = همان مانده، ولی از جدول‌های واقعیِ دخل:
 *       CUSTOMERS      ← CustomerLedger (به‌تفکیکِ مشتری)
 *       SUPPLIERS      ← PurchaseInvoice (confirmed − cancelled)
 *       CHEQUES        ← چک‌های دریافتیِ دستِ‌ما (IN_HAND) منهای چکِ پرداختی به مشتری
 *       SALES          ← −جمعِ مبلغِ فاکتورهای فروشِ باطل‌نشده − جمعِ اصلاحیه‌ها
 *       DISCOUNT       ← تخفیفِ فاکتورهای باطل‌نشده (ردیفی + سرِ فاکتور)
 *       FINANCE_CHARGE ← −درآمدِ تفاوتِ مدت‌دارِ فاکتورها − سودِ چک‌های رسیدها
 *       SALES_RETURN   ← جمعِ مبلغِ مرجوعی‌ها
 *
 * این دو ستون از مسیرهای کدِ جدا می‌آیند (سرویس‌های پستینگ در برابر همین
 * جدول‌های عملیاتی)؛ اگر روزی پستینگِ یک اکشن از فرمولش جدا بیفتد یا اکشنی
 * سند نگیرد، همین‌جا اختلافِ غیرصفر ظاهر می‌شود و گزارش قرمز می‌شود.
 *
 * دو چیز دیگر همیشه چک می‌شوند:
 *   - موازنه‌ی هر سند (جمعِ خطوط = صفر) — باید همیشه برقرار باشد.
 *   - پوششِ سند: هر سندِ عملیاتیِ پول‌دار (فاکتور، رسید، مرجوعی، اصلاحیه،
 *     پرداخت، برگشت، خرید) باید سندِ مالیِ خودش را داشته باشد.
 *
 * محدودیتِ آگاهانه: حساب‌های CASH/BANK/REFUND_PAYABLE/COGS/INVENTORY مدلِ
 * عملیاتیِ مستقل ندارند (صندوق فیزیکی است، بانک از رویدادِ سپردنِ چک تعریف
 * می‌شود و بهای تمام‌شده به تاریخچه‌ی قیمت خرید وابسته است)؛ این‌ها در گزارش
 * informational می‌آیند و با «پوششِ سند» و بقیه‌ی حساب‌ها به‌طور غیرمستقیم
 * پاسداری می‌شوند.
 */
@Injectable()
export class ReconciliationService {
  constructor(private prisma: PrismaService) {}

  async reconcile(): Promise<ReconciliationReport> {
    const prismaAny = this.prisma as unknown as {
      treasuryTransaction?: {
        findMany: (args: unknown) => Promise<Array<{ id: string; amount: number }>>;
      };
      projectPayment?: {
        findMany: (
          args: unknown,
        ) => Promise<Array<{ id: string; amount: number; createdAt?: Date }>>;
      };
    };

    // کوئری‌های دسته‌ای — همه‌ی جدول‌های مالی در یک گام.
    const [
      vouchers,
      lines,
      ledgerRows,
      invoices,
      corrections,
      returns,
      purchases,
      inHandCheques,
      payouts,
      receiptChequeRows,
      receipts,
      reversals,
      projectContracts,
      payableCheques,
      endorsedReceivables,
      treasuryAccounts,
      allCheques,
      treasuryTransfers,
      projectPayments,
    ] = await Promise.all([
      this.prisma.voucher.findMany({
        select: {
          id: true,
          sourceType: true,
          sourceId: true,
          reversesVoucherId: true,
        },
      }),
      this.prisma.voucherLine.findMany({
        select: {
          account: true,
          amount: true,
          customerId: true,
          voucherId: true,
          treasuryAccountId: true,
        },
      }),
      this.prisma.customerLedger.findMany({
        select: { customerId: true, amount: true, type: true },
      }),
      this.prisma.saleInvoice.findMany({
        select: {
          id: true,
          status: true,
          subtotal: true,
          discount: true,
          financeCharge: true,
          lines: {
            where: { action: 'SALE' },
            select: { lineDiscount: true },
          },
        },
      }),
      this.prisma.saleCorrection.findMany({
        select: { id: true, amountAdjust: true },
      }),
      this.prisma.saleReturn.findMany({
        select: {
          id: true,
          refundAmount: true,
          refundMethod: true,
          invoice: { select: { status: true } },
        },
      }),
      this.prisma.purchaseInvoice.findMany({
        select: { id: true, status: true, total: true, payMethod: true },
      }),
      this.prisma.cheque.findMany({
        where: { status: 'IN_HAND' },
        select: {
          amount: true,
          chequeType: true,
          payment: { select: { amount: true } },
          receiptPayment: { select: { amount: true } },
        },
      }),
      this.prisma.customerPayout.findMany({
        select: { id: true, method: true, amount: true },
      }),
      this.prisma.receiptPayment.findMany({
        where: { method: PaymentMethod.CHEQUE },
        select: { cheque: { select: { charge: true } } },
      }),
      this.prisma.receipt.findMany({ select: { id: true, receiptKind: true } }),
      this.prisma.paymentReversal.findMany({ select: { id: true } }),
      this.prisma.projectContract.findMany({
        select: {
          id: true,
          totalAmount: true,
          discount: true,
          tax: true,
          ledgerVersion: true,
          createdAt: true,
          productionOrder: {
            select: {
              customerId: true,
              referrerId: true,
              projectOrigin: true,
            },
          },
        },
      }),
      this.prisma.cheque.findMany({
        where: {
          chequeType: 'PAYABLE',
          supplierId: { not: null },
          status: {
            notIn: [
              ChequeStatus.BOUNCED,
              ChequeStatus.RETURNED,
              ChequeStatus.CANCELLED,
            ],
          },
        },
        select: { amount: true, status: true },
      }),
      this.prisma.cheque.findMany({
        where: {
          status: 'PASSED',
          chequeType: 'RECEIVABLE',
        },
        select: { amount: true },
      }),
      this.prisma.treasuryAccount.findMany({
        select: { id: true, name: true, type: true, balance: true },
      }),
      this.prisma.cheque.findMany({
        select: {
          id: true,
          status: true,
          chequeType: true,
          amount: true,
          paymentId: true,
          receiptPaymentId: true,
          customerId: true,
          targetAccountId: true,
          createdAt: true,
          payment: { select: { amount: true } },
          receiptPayment: {
            select: {
              amount: true,
              receipt: {
                select: {
                  receiptKind: true,
                  customerId: true,
                },
              },
            },
          },
        },
      }),
      typeof prismaAny.treasuryTransaction?.findMany === 'function'
        ? prismaAny.treasuryTransaction.findMany({
            where: { type: 'TRANSFER' },
            select: { id: true, amount: true },
          })
        : Promise.resolve([]),
      typeof prismaAny.projectPayment?.findMany === 'function'
        ? prismaAny.projectPayment.findMany({
            select: { id: true, amount: true, createdAt: true },
          })
        : Promise.resolve([]),
    ]);

    // ─── سمتِ اول: مانده از سندها ───────────────────────────────────────────
    const accountFromVouchers = new Map<FixedAccount, number>();
    const customerFromVouchers = new Map<string, number>();
    const treasuryFromVouchers = new Map<string, number>();
    const perVoucherSum = new Map<string, number>();

    for (const l of lines) {
      accountFromVouchers.set(
        l.account,
        (accountFromVouchers.get(l.account) ?? 0) + l.amount,
      );
      if (l.account === FixedAccount.CUSTOMERS && l.customerId) {
        customerFromVouchers.set(
          l.customerId,
          (customerFromVouchers.get(l.customerId) ?? 0) + l.amount,
        );
      }
      if (l.treasuryAccountId) {
        treasuryFromVouchers.set(
          l.treasuryAccountId,
          (treasuryFromVouchers.get(l.treasuryAccountId) ?? 0) + l.amount,
        );
      }
      perVoucherSum.set(
        l.voucherId,
        (perVoucherSum.get(l.voucherId) ?? 0) + l.amount,
      );
    }

    let unbalanced = 0;
    for (const sum of perVoucherSum.values()) {
      if (Math.abs(sum) > EPS) unbalanced += 1;
    }

    // ─── سمتِ دوم: مانده از مدلِ عملیاتی ────────────────────────────────────
    // CUSTOMERS — دفترِ مشتری تنها مرجعِ مانده است. ردیف‌های دستی (مانده‌ی اول
    // دوره / اصلاح دستی) عمداً سند ندارند، پس از مقایسه بیرون‌اند.
    const customerFromOps = new Map<string, number>();
    for (const r of ledgerRows) {
      if (r.type === LedgerEntryType.OPENING) continue;
      if (r.type === LedgerEntryType.ADJUSTMENT) continue;
      customerFromOps.set(
        r.customerId,
        (customerFromOps.get(r.customerId) ?? 0) + r.amount,
      );
    }

    // SUPPLIERS — هر فاکتور خریدِ confirmed بدهیِ منفی ساخته و ابطالش با سند معکوس صفرش کرده؛
    // بنابراین ردیف CANCELLED خالص صفر دارد و نباید دوباره جمع شود (عین منطق فاکتور فروش).
    let supplierDebt = 0;
    for (const p of purchases) {
      if (p.status === PurchaseStatus.CANCELLED) continue;
      const pm = (p as { payMethod?: PaymentMethod | null }).payMethod;
      if (pm === PaymentMethod.CASH || pm === PaymentMethod.CARD) continue;
      supplierDebt += p.total;
    }
    const suppliersFromOps =
      -supplierDebt +
      payableCheques.reduce((s, c) => s + (c.amount ?? 0), 0) +
      endorsedReceivables.reduce((s, c) => s + (c.amount ?? 0), 0);

    // CHEQUES — چک‌های دریافتیِ هنوز نزدِ ما؛ چکِ پرداختی به مشتری از کشو بیرون رفته.
    let chequesInHand = 0;
    for (const c of inHandCheques) {
      if (c.chequeType === 'PAYABLE') continue;
      chequesInHand +=
        c.amount ?? c.payment?.amount ?? c.receiptPayment?.amount ?? 0;
    }
    let chequesIssued = 0;
    for (const p of payouts) {
      if (p.method === PaymentMethod.CHEQUE) chequesIssued += p.amount;
    }
    const chequesFromOps = chequesInHand - chequesIssued;

    // CHEQUES_PAYABLE — تعهد چک‌های پرداختیِ هنوز وصول‌نشده (بستانکار).
    const payableOutstanding = -payableCheques
      .filter((c) => c.status === 'IN_HAND' || c.status === 'DEPOSITED')
      .reduce((s, c) => s + (c.amount ?? 0), 0);

    // SALES / DISCOUNT / FINANCE_CHARGE — از خودِ فاکتورهای باطل‌نشده.
    // ابطال، اثرِ فاکتور را در سندها خنثی می‌کند (فروش +gross در برابر −grossِ
    // سندِ فروش) پس فاکتورِ باطل‌شده در این سمت نمی‌آید.
    let salesGross = 0;
    let discounts = 0;
    let financeCharges = 0;
    for (const inv of invoices) {
      if (inv.status === InvoiceStatus.CANCELLED) continue;
      const lineDiscounts = inv.lines.reduce(
        (s, l) => s + (l.lineDiscount ?? 0),
        0,
      );
      // فروشِ ناخالص = subtotal + تخفیفِ ردیف‌ها (همان شکل‌دهیِ سندِ فروش).
      salesGross += inv.subtotal + lineDiscounts;
      discounts += lineDiscounts + inv.discount;
      financeCharges += inv.financeCharge ?? 0;
    }
    let correctionsTotal = 0;
    for (const c of corrections) correctionsTotal += c.amountAdjust;
    // قراردادهای پروژه هم بدهیِ مشتری و درآمدِ فروش می‌سازند (سند PROJECT_CONTRACT)؛
    // فقط قراردادهایی که طرفِ بدهکار دارند، چون سندشان هم فقط برای آن‌ها صادر می‌شود.
    // قراردادهای قدیمیِ پیش از cutover بدون backfill مستثنا می‌شوند؛ قراردادهای جدید
    // پس از cutover حتی اگر سندشان جا افتاده باشد حتماً در محاسبه و کنترل پوشش می‌آیند.
    let projectContractsTotal = 0;
    const voucheredContracts = new Set(
      vouchers
        .filter((v) => v.sourceType === VoucherSourceType.PROJECT_CONTRACT && v.sourceId)
        .map((v) => v.sourceId!),
    );
    const requiredProjectContractIds: string[] = [];
    for (const pc of projectContracts) {
      const order = pc.productionOrder;
      const debtorId =
        order?.projectOrigin === 'COLLABORATOR_REFERRAL' && order.referrerId
          ? order.referrerId
          : order?.customerId;
      if (!debtorId) continue;
      const payable = Math.max(0, pc.totalAmount - pc.discount + pc.tax);
      if (payable <= 0) continue;

      const pcExtended = pc as typeof pc & {
        createdAt?: Date;
        ledgerVersion?: number;
      };
      const afterCutover = pcExtended.createdAt
        ? pcExtended.createdAt >= PROJECT_CONTRACT_VOUCHER_CUTOVER
        : true;
      const included =
        afterCutover ||
        (pcExtended.ledgerVersion ?? 0) > 0 ||
        voucheredContracts.has(pc.id);
      if (!included) continue;

      requiredProjectContractIds.push(pc.id);
      projectContractsTotal += payable;
    }
    // اصلاحیه قبلاً `saleInvoice.subtotal` را در جا تغییر داده است پس نباید
    // دوباره با `correctionsTotal` جمع شود.
    const salesFromOps = -salesGross - projectContractsTotal;

    let returnTotal = 0;
    for (const r of returns) {
      const invStatus = (r as { invoice?: { status?: InvoiceStatus } }).invoice?.status;
      const method = (r as { refundMethod?: PaymentMethod }).refundMethod;
      // اگر فاکتور پس از مرجوعی اعتباری باطل شده باشد، سند SALE_CANCEL اثر SALES_RETURN آن را برگردانده است.
      if (invStatus === InvoiceStatus.CANCELLED && method === PaymentMethod.CREDIT) {
        continue;
      }
      returnTotal += r.refundAmount;
    }

    // سودِ تفاوتِ مدت‌دارِ چکِ رسیدها — در سندِ رسید به‌جای کسرِ بدهیِ کامل،
    // جدا بستانکارِ FINANCE_CHARGE می‌شود.
    let receiptChargeTotal = 0;
    for (const r of receiptChequeRows) {
      receiptChargeTotal += r.cheque?.charge ?? 0;
    }
    const financeFromOps = -financeCharges - receiptChargeTotal;

    const operational = new Map<FixedAccount, number>([
      [
        FixedAccount.CUSTOMERS,
        [...customerFromOps.values()].reduce((a, b) => a + b, 0),
      ],
      [FixedAccount.SUPPLIERS, suppliersFromOps],
      [FixedAccount.CHEQUES, chequesFromOps],
      [FixedAccount.CHEQUES_PAYABLE, payableOutstanding],
      [FixedAccount.SALES, salesFromOps],
      [FixedAccount.DISCOUNT, discounts],
      [FixedAccount.FINANCE_CHARGE, financeFromOps],
      [FixedAccount.SALES_RETURN, returnTotal],
    ]);

    // حساب‌هایی که مدلِ عملیاتیِ مستقل ندارند — فقط گزارشِ مانده‌ی سند.
    const infoNotes: Partial<Record<FixedAccount, string>> = {
      CASH: 'صندوق فیزیکی است؛ حرکتش از سندِ فروش/رسید/مرجوعی/پرداخت ساخته می‌شود',
      BANK: 'از رویدادِ سپردن/برگشتِ چک و تراکنش‌های بانکی تعریف می‌شود — تاریخچه‌ی مستقل ندارد',
      OPENING_BALANCE:
        'ماندهٔ افتتاحیهٔ حساب‌های خزانه — از سندهای افتتاحیه و اسناد دستی ثبت می‌شود',
      REFUND_PAYABLE:
        'حسابِ داخلیِ سندها — ابطال بستانکارش کرد، پرداختِ بازپرداخت بدهکارش می‌کند',
      INVENTORY:
        'بهای تمام‌شده به تاریخچه‌ی قیمتِ خرید وابسته است — پوششِ سند پاسدارش است',
      COGS: 'بهای تمام‌شده به تاریخچه‌ی قیمتِ خرید وابسته است — پوششِ سند پاسدارش است',
      FIXED_ASSETS: 'اموال ثابت طبق اسناد افتتاحیه و اسقاط',
      ACCUMULATED_DEPRECIATION: 'اسناد استهلاک و اسقاط',
      STAFF_ADVANCE:
        'مساعده و تنخواه پرسنل — از دریافت و پرداخت‌های پرسنلی و اسناد دستی ثبت می‌شود',
      OPERATING_EXPENSE:
        'هزینه‌های عملیاتی و پرسنلی — از پرداخت‌های پرسنلی و اسناد دستی ثبت می‌شود',
    };

    const accounts: AccountBalanceRow[] = (
      Object.keys(FixedAccount) as FixedAccount[]
    )
      .map((account) => {
        const fromVouchers = accountFromVouchers.get(account) ?? 0;
        const ops = operational.get(account);
        if (ops === undefined) {
          return {
            account,
            label: ACCOUNT_LABELS[account] ?? account,
            kind: 'informational' as const,
            fromVouchers,
            fromOperations: null,
            difference: null,
            note: infoNotes[account] ?? null,
          };
        }
        return {
          account,
          label: ACCOUNT_LABELS[account] ?? account,
          kind: 'operational' as const,
          fromVouchers,
          fromOperations: ops,
          difference: fromVouchers - ops,
          note: null,
        };
      })
      // ترتیبِ ثابت: سمتِ دارایی/بدهی اول، بعد حساب‌های عملیاتی.
      .sort((a, b) =>
        a.kind === b.kind ? 0 : a.kind === 'operational' ? -1 : 1,
      );

    // ─── مشتری‌ها ───────────────────────────────────────────────────────────
    const customerIds = new Set([
      ...customerFromVouchers.keys(),
      ...customerFromOps.keys(),
    ]);
    const customers: CustomerBalanceRow[] = [...customerIds]
      .map((customerId) => {
        const v = customerFromVouchers.get(customerId) ?? 0;
        const o = customerFromOps.get(customerId) ?? 0;
        return {
          customerId,
          fromVouchers: v,
          fromOperations: o,
          difference: v - o,
        };
      })
      .sort((a, b) => a.customerId.localeCompare(b.customerId));

    // ─── حساب‌های خزانه: موجودی عملیاتی در برابر خطوط سندِ همان حساب ────────
    const treasuryAccountRows: TreasuryAccountBalanceRow[] = treasuryAccounts
      .map((a) => {
        const v = treasuryFromVouchers.get(a.id) ?? 0;
        return {
          id: a.id,
          name: a.name,
          type: a.type,
          fromVouchers: v,
          fromOperations: a.balance,
          difference: v - a.balance,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    // ─── پوششِ سند: تطبیق یک‌به‌یک (bijection) روی sourceId برای همه ۲۰ نوع سند ───
    type VoucherBrief = {
      id?: string;
      sourceType: VoucherSourceType;
      sourceId?: string;
      reversesVoucherId?: string | null;
    };
    const vouchersByType = new Map<VoucherSourceType, VoucherBrief[]>();
    for (const v of vouchers as VoucherBrief[]) {
      const arr = vouchersByType.get(v.sourceType) ?? [];
      arr.push(v);
      vouchersByType.set(v.sourceType, arr);
    }

    const checkBijection = (
      sourceType: VoucherSourceType,
      expectedIds: string[],
    ): CoverageRow => {
      const expectedSet = new Set(expectedIds);
      const list = vouchersByType.get(sourceType) ?? [];
      const hasSourceIds = list.every((v) => typeof v.sourceId === 'string' && v.sourceId.length > 0);
      if (!hasSourceIds) {
        return {
          sourceType,
          label: SOURCE_LABELS[sourceType] ?? sourceType,
          documents: expectedSet.size,
          vouchers: list.length,
          ok: expectedSet.size === list.length,
        };
      }
      const counts = new Map<string, number>();
      let orphans = 0;
      for (const v of list) {
        const sid = v.sourceId!;
        if (!expectedSet.has(sid)) {
          orphans += 1;
        }
        counts.set(sid, (counts.get(sid) ?? 0) + 1);
      }
      let missing = 0;
      for (const id of expectedSet) {
        if (!counts.has(id)) missing += 1;
      }
      let duplicates = 0;
      for (const n of counts.values()) {
        if (n > 1) duplicates += n - 1;
      }
      return {
        sourceType,
        label: SOURCE_LABELS[sourceType] ?? sourceType,
        documents: expectedSet.size,
        vouchers: list.length,
        missing,
        duplicates,
        orphans,
        ok:
          expectedSet.size === list.length &&
          missing === 0 &&
          duplicates === 0 &&
          orphans === 0,
      };
    };

    const checkLifecycle = (
      sourceType: VoucherSourceType,
      requiredIds: string[],
      allowedIds: string[],
      allowMultiplePerSource: boolean,
    ): CoverageRow => {
      const requiredSet = new Set(requiredIds);
      const allowedSet = new Set([...requiredIds, ...allowedIds]);
      const list = vouchersByType.get(sourceType) ?? [];
      const hasSourceIds = list.every((v) => typeof v.sourceId === 'string' && v.sourceId.length > 0);
      if (!hasSourceIds) {
        return {
          sourceType,
          label: SOURCE_LABELS[sourceType] ?? sourceType,
          documents: requiredSet.size,
          vouchers: list.length,
          ok: allowMultiplePerSource ? list.length >= requiredSet.size : list.length === requiredSet.size,
        };
      }
      const counts = new Map<string, number>();
      let orphans = 0;
      const validFound = new Set<string>();
      for (const v of list) {
        const sid = v.sourceId!;
        if (!allowedSet.has(sid)) {
          orphans += 1;
        } else {
          validFound.add(sid);
        }
        counts.set(sid, (counts.get(sid) ?? 0) + 1);
      }
      let missing = 0;
      for (const id of requiredSet) {
        if (!counts.has(id)) missing += 1;
      }
      let duplicates = 0;
      if (!allowMultiplePerSource) {
        for (const n of counts.values()) {
          if (n > 1) duplicates += n - 1;
        }
      }
      const docIds = new Set([...requiredSet, ...validFound]);
      return {
        sourceType,
        label: SOURCE_LABELS[sourceType] ?? sourceType,
        documents: docIds.size,
        vouchers: list.length,
        missing,
        duplicates,
        orphans,
        ok: missing === 0 && duplicates === 0 && orphans === 0,
      };
    };

    const cancelledInvoices = invoices
      .filter((i) => i.status === InvoiceStatus.CANCELLED)
      .map((i) => i.id);
    const cancelledPurchases = purchases
      .filter((p) => p.status === PurchaseStatus.CANCELLED)
      .map((p) => p.id);
    // اصلاحیه‌ی بی‌اثر (مبلغ صفر و بی‌تغییرِ تعداد) عمداً سند ندارد.
    const effectfulCorrections = corrections
      .filter((c) => c.amountAdjust !== 0)
      .map((c) => c.id);

    const customerReceipts = receipts
      .filter((r) => (r as { receiptKind?: string }).receiptKind !== 'EMPLOYEE')
      .map((r) => r.id);
    const employeeReceipts = receipts
      .filter((r) => (r as { receiptKind?: string }).receiptKind === 'EMPLOYEE')
      .map((r) => r.id);

    // تفکیک چک‌های فروش از چک‌های دستی/پرسنلی خزانه
    const isEmployeeChequeRow = (c: (typeof allCheques)[number]) =>
      c.receiptPayment?.receipt?.receiptKind === 'EMPLOYEE' ||
      (!!c.receiptPaymentId &&
        c.customerId === null &&
        !c.paymentId &&
        (!c.receiptPayment?.receipt || c.receiptPayment.receipt.customerId === null));
    const isSalesChequeRow = (c: (typeof allCheques)[number]) =>
      !isEmployeeChequeRow(c) && !!(c.paymentId || c.receiptPaymentId);

    const salesCheques = allCheques.filter((c) => c.id && isSalesChequeRow(c));
    const treasuryCheques = allCheques.filter((c) => c.id && !isSalesChequeRow(c));
    const voucheredTreasuryCheques = new Set(
      (vouchersByType.get(VoucherSourceType.TREASURY_CHEQUE) ?? [])
        .map((v) => v.sourceId)
        .filter((s): s is string => !!s),
    );
    const requiredTreasuryChequeIds = treasuryCheques
      .filter((c) => {
        const amt = Math.round(
          Number(c.amount ?? c.payment?.amount ?? c.receiptPayment?.amount ?? 0),
        );
        if (!(amt > 0)) return false;
        const afterCut = c.createdAt ? c.createdAt >= TREASURY_VOUCHER_CUTOVER : true;
        return afterCut || voucheredTreasuryCheques.has(c.id);
      })
      .map((c) => c.id);

    const voucheredProjectPayments = new Set(
      (vouchersByType.get(VoucherSourceType.PROJECT_PAYMENT) ?? [])
        .map((v) => v.sourceId)
        .filter((s): s is string => !!s),
    );
    const requiredProjectPaymentIds = projectPayments
      .filter((p) => {
        if (!(Math.round(Number(p.amount ?? 0)) > 0)) return false;
        const afterCut = p.createdAt ? p.createdAt >= TREASURY_VOUCHER_CUTOVER : true;
        return afterCut || voucheredProjectPayments.has(p.id);
      })
      .map((p) => p.id);

    // اسناد دستی: بررسی معتبر بودن sourceId و معکوس‌ها
    const manualVouchers = vouchersByType.get(VoucherSourceType.MANUAL) ?? [];
    const manualIds = new Set(
      manualVouchers.map((v) => v.id).filter((id): id is string => !!id),
    );
    let invalidManualCount = 0;
    for (const mv of manualVouchers) {
      const hasSid = !mv.sourceId ? false : mv.sourceId.trim().length > 0;
      const validRev =
        !mv.reversesVoucherId ||
        (mv.reversesVoucherId !== mv.id && manualIds.has(mv.reversesVoucherId));
      if ((mv.sourceId !== undefined && !hasSid) || !validRev) {
        invalidManualCount += 1;
      }
    }

    const validTreasuryOpeningVouchers = (
      vouchersByType.get(VoucherSourceType.TREASURY_OPENING) ?? []
    ).filter((v) => v.sourceId && treasuryAccounts.some((a) => a.id === v.sourceId));

    const coverage: CoverageRow[] = [
      checkBijection(
        VoucherSourceType.SALE_INVOICE,
        invoices.map((i) => i.id).filter(Boolean),
      ),
      checkBijection(VoucherSourceType.SALE_CANCEL, cancelledInvoices.filter(Boolean)),
      checkBijection(VoucherSourceType.RECEIPT, customerReceipts.filter(Boolean)),
      checkBijection(VoucherSourceType.EMPLOYEE_RECEIPT, employeeReceipts.filter(Boolean)),
      checkBijection(
        VoucherSourceType.SALE_RETURN,
        returns.map((r) => r.id).filter(Boolean),
      ),
      checkBijection(VoucherSourceType.SALE_CORRECTION, effectfulCorrections.filter(Boolean)),
      checkBijection(
        VoucherSourceType.PURCHASE_INVOICE,
        purchases.map((p) => p.id).filter(Boolean),
      ),
      checkBijection(VoucherSourceType.PURCHASE_CANCEL, cancelledPurchases.filter(Boolean)),
      checkBijection(
        VoucherSourceType.CUSTOMER_PAYOUT,
        payouts.map((p) => p.id).filter(Boolean),
      ),
      checkBijection(
        VoucherSourceType.PAYMENT_REVERSAL,
        reversals.map((r) => r.id).filter(Boolean),
      ),
      checkLifecycle(
        VoucherSourceType.CHEQUE_DEPOSIT,
        salesCheques
          .filter((c) => c.status === ChequeStatus.DEPOSITED)
          .map((c) => c.id),
        salesCheques
          .filter(
            (c) =>
              c.status === ChequeStatus.DEPOSITED ||
              c.status === ChequeStatus.CASHED ||
              c.status === ChequeStatus.BOUNCED,
          )
          .map((c) => c.id),
        false,
      ),
      checkLifecycle(
        VoucherSourceType.CHEQUE_BOUNCED,
        allCheques
          .filter((c) => c.id && (isSalesChequeRow(c) || isEmployeeChequeRow(c)) && c.status === ChequeStatus.BOUNCED)
          .map((c) => c.id),
        allCheques
          .filter(
            (c) =>
              c.id &&
              (isSalesChequeRow(c) || isEmployeeChequeRow(c)) &&
              (c.status === ChequeStatus.BOUNCED || c.status === ChequeStatus.CASHED),
          )
          .map((c) => c.id),
        false,
      ),
      checkBijection(
        VoucherSourceType.CHEQUE_CASHED,
        allCheques
          .filter((c) => c.id && (isSalesChequeRow(c) || isEmployeeChequeRow(c)) && c.status === ChequeStatus.CASHED)
          .map((c) => c.id),
      ),
      checkLifecycle(
        VoucherSourceType.PAYMENT_RECOMPOSE,
        [],
        invoices.map((i) => i.id).filter(Boolean),
        true,
      ),
      checkBijection(
        VoucherSourceType.TREASURY_TRANSFER,
        treasuryTransfers.filter((t) => Math.round(Number(t.amount ?? 0)) > 0).map((t) => t.id),
      ),
      checkLifecycle(
        VoucherSourceType.TREASURY_CHEQUE,
        requiredTreasuryChequeIds,
        treasuryCheques.map((c) => c.id),
        true,
      ),
      checkLifecycle(
        VoucherSourceType.TREASURY_OPENING,
        validTreasuryOpeningVouchers
          .map((v) => v.sourceId!)
          .filter(Boolean),
        treasuryAccounts.map((a) => a.id),
        false,
      ),
      checkLifecycle(
        VoucherSourceType.PROJECT_CONTRACT,
        requiredProjectContractIds,
        requiredProjectContractIds,
        true,
      ),
      checkBijection(VoucherSourceType.PROJECT_PAYMENT, requiredProjectPaymentIds),
      {
        sourceType: VoucherSourceType.MANUAL,
        label: SOURCE_LABELS[VoucherSourceType.MANUAL],
        documents: manualVouchers.length - invalidManualCount,
        vouchers: manualVouchers.length,
        orphans: invalidManualCount,
        ok: invalidManualCount === 0,
      },
    ];

    const operationalDiffers = accounts.some(
      (r) => r.kind === 'operational' && Math.abs(r.difference ?? 0) > EPS,
    );
    const customerDiffers = customers.some((c) => Math.abs(c.difference) > EPS);
    const treasuryDiffers = treasuryAccountRows.some(
      (r) => Math.abs(r.difference) > EPS,
    );
    const coverageOk = coverage.every((c) => c.ok);

    return {
      ok:
        !operationalDiffers &&
        !customerDiffers &&
        !treasuryDiffers &&
        unbalanced === 0 &&
        coverageOk,
      generatedAt: new Date(),
      journal: { vouchers: vouchers.length, unbalanced },
      accounts,
      customers,
      treasuryAccounts: treasuryAccountRows,
      coverage,
    };
  }
}
