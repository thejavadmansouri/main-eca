import { BadRequestException } from '@nestjs/common';
import { FixedAccount, PaymentMethod, Prisma } from '@prisma/client';

/** حساب دفتریِ متناظر با نوع حساب خزانه (بانک یا صندوق). */
export function ledgerAccountForTreasuryType(type: string): FixedAccount {
  return type === 'BANK' ? FixedAccount.BANK : FixedAccount.CASH;
}

type TreasuryAccountLite = {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
};

/**
 * حساب خزانهٔ یک پرداخت: اول override دستی، بعد نگاشتِ روش پرداخت.
 *
 * `null` یعنی هیچ حسابی تعیین نشده؛ در این حالت رفتار قبلی (سند صندوق بدون
 * تفصیل) حفظ می‌شود تا داده‌های قدیمی و تست‌های واحد نشکنند.
 */
export async function resolveTreasuryAccount(
  tx: Prisma.TransactionClient,
  method: PaymentMethod,
  overrideId?: string | null,
): Promise<TreasuryAccountLite | null> {
  // تست‌های واحد ممکن است این مدل‌ها را در mock نداشته باشند.
  const client = tx as unknown as {
    treasuryAccount?: {
      findUnique: (args: unknown) => Promise<TreasuryAccountLite | null>;
    };
    treasuryPaymentRule?: {
      findUnique: (args: unknown) => Promise<{
        treasuryAccountId: string;
      } | null>;
    };
  };
  if (!client.treasuryAccount) return null;

  if (overrideId) {
    const account = await client.treasuryAccount.findUnique({
      where: { id: overrideId },
    });
    if (!account)
      throw new BadRequestException('حساب خزانهٔ انتخاب‌شده یافت نشد.');
    if (!account.isActive) {
      throw new BadRequestException('حساب خزانهٔ انتخاب‌شده غیرفعال است.');
    }
    return account;
  }

  if (!client.treasuryPaymentRule) return null;
  const rule = await client.treasuryPaymentRule.findUnique({
    where: { method },
  });
  if (!rule) return null;

  const account = await client.treasuryAccount.findUnique({
    where: { id: rule.treasuryAccountId },
  });
  if (!account || !account.isActive) return null;
  return account;
}

/** شمارهٔ یکتای تراکنش خزانه از سکانس دیتابیس. */
export async function nextTreasuryTransactionNumber(
  tx: Prisma.TransactionClient,
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ nextval: bigint }>>`
    SELECT nextval('treasury_transaction_seq') AS nextval
  `;
  const seq = Number(rows[0]?.nextval ?? 0);
  const now = new Date();
  const year = Number(
    new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      timeZone: 'Asia/Tehran',
    })
      .format(now)
      .replace(/\D/g, ''),
  );
  return `TR-${year}-${String(seq).padStart(4, '0')}`;
}

/** واریز وجه به یک حساب خزانه + ثبت تراکنش (در همان تراکنش مالی). */
export async function recordTreasuryInflow(
  tx: Prisma.TransactionClient,
  account: TreasuryAccountLite,
  amount: number,
  description: string,
  voucherId?: string | null,
): Promise<void> {
  const value = Math.round(amount);
  if (!(value > 0)) return;
  await tx.treasuryAccount.update({
    where: { id: account.id },
    data: { balance: { increment: value } },
  });
  await tx.treasuryTransaction.create({
    data: {
      transactionNumber: await nextTreasuryTransactionNumber(tx),
      type: 'DEPOSIT',
      targetAccountId: account.id,
      amount: value,
      description,
      ...(voucherId ? { voucherId } : {}),
    },
  });
}

/** برداشت وجه از یک حساب خزانه با کنترل کفایت موجودی. */
export async function recordTreasuryOutflow(
  tx: Prisma.TransactionClient,
  account: TreasuryAccountLite,
  amount: number,
  description: string,
  voucherId?: string | null,
): Promise<void> {
  const value = Math.round(amount);
  if (!(value > 0)) return;
  const debited = await tx.treasuryAccount.updateMany({
    where: { id: account.id, balance: { gte: value } },
    data: { balance: { decrement: value } },
  });
  if (debited.count === 0) {
    throw new BadRequestException(
      `موجودی ${account.name} برای این پرداخت کافی نیست.`,
    );
  }
  await tx.treasuryTransaction.create({
    data: {
      transactionNumber: await nextTreasuryTransactionNumber(tx),
      type: 'WITHDRAWAL',
      sourceAccountId: account.id,
      amount: value,
      description,
      ...(voucherId ? { voucherId } : {}),
    },
  });
}
