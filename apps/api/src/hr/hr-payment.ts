import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export async function postStaffPayment(
  tx: Prisma.TransactionClient,
  payment: {
    kind: 'advance' | 'salary';
    id: string;
    amount: number;
    accountId?: string;
    userId: string;
    date: Date;
    reference?: string | null;
    recovered?: number;
    afterReversalId?: string;
  },
) {
  const {
    amount,
    accountId,
    userId,
    date,
    reference,
    kind,
    id,
    recovered = 0,
  } = payment;
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    (amount === 0 && kind !== 'salary') ||
    (amount > 0 && !accountId) ||
    !Number.isSafeInteger(recovered) ||
    recovered < 0 ||
    !Number.isSafeInteger(amount + recovered)
  ) {
    throw new BadRequestException('حساب پرداخت و مبلغ صحیح ریالی الزامی است.');
  }
  const key = 'HR-' + kind + '-' + id + (payment.afterReversalId ? '-after-' + payment.afterReversalId : '');
  if (amount === 0) {
    if (!recovered) return null;
    const settlement = await tx.voucher.create({
      data: {
        sourceType: 'PAYROLL_SALARY',
        sourceId: id,
        userId,
        note: 'تسویه مساعده از حقوق بدون انتقال وجه ' + id,
        idempotencyKey: key,
        lines: {
          create: [
            { account: 'OPERATING_EXPENSE', amount: recovered },
            { account: 'STAFF_ADVANCE', amount: -recovered },
          ],
        },
      },
    });
    return settlement.id;
  }
  const account = await tx.treasuryAccount.findUnique({
    where: { id: accountId },
  });
  if (!account?.isActive)
    throw new BadRequestException('حساب خزانه فعال نیست.');
  const debit = await tx.treasuryAccount.updateMany({
    where: { id: accountId, isActive: true, balance: { gte: amount } },
    data: { balance: { decrement: amount } },
  });
  if (debit.count !== 1)
    throw new BadRequestException('موجودی حساب کافی نیست.');
  const note = (kind === 'salary' ? 'پرداخت حقوق ' : 'پرداخت مساعده ') + id;
  const voucher = await tx.voucher.create({
    data: {
      sourceType: kind === 'salary' ? 'PAYROLL_SALARY' : 'PAYROLL_ADVANCE',
      sourceId: id,
      userId,
      note,
      idempotencyKey: key,
      lines: {
        create: [
          {
            account: kind === 'salary' ? 'OPERATING_EXPENSE' : 'STAFF_ADVANCE',
            amount: amount + recovered,
          },
          {
            account: account.type === 'BANK' ? 'BANK' : 'CASH',
            amount: -amount,
            treasuryAccountId: accountId,
          },
          ...(recovered
            ? [{ account: 'STAFF_ADVANCE' as const, amount: -recovered }]
            : []),
        ],
      },
    },
  });
  await tx.treasuryTransaction.create({
    data: {
      transactionNumber: key,
      transactionDate: date,
      trackingCode: reference,
      type: kind === 'salary' ? 'EXPENSE' : 'WITHDRAWAL',
      sourceAccountId: accountId,
      amount,
      description: note,
      voucherId: voucher.id,
    },
  });
  return voucher.id;
}
