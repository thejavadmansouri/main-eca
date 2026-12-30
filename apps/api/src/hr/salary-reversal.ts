import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

function mismatch(): never {
  throw new ConflictException('سند، گردش خزانه یا کسورات با فیش تطبیق ندارد. مغایرت را بررسی کنید.');
}

// Record a confirmed return of funds. This transaction never initiates a bank transfer.
export async function reverseSalary(
  tx: Prisma.TransactionClient,
  slipId: string,
  voucherId: string,
  userId: string,
  reason: string,
) {
  const note = reason.trim();
  if (note.length < 5 || note.length > 500) {
    throw new BadRequestException('دلیل برگشت باید بین ۵ و ۵۰۰ نویسه باشد.');
  }
  // Use the same lock order as paySalary. A retry targets one original voucher,
  // even when the same slip has since been paid again.
  await tx.$queryRaw`SELECT "id" FROM "PayrollSlip" WHERE "id" = ${slipId} FOR UPDATE`;
  const slip = await tx.payrollSlip.findUnique({ where: { id: slipId } });
  if (!slip) throw new NotFoundException('فیش یافت نشد.');
  await tx.$queryRaw`SELECT "id" FROM "PayrollPeriod" WHERE "id" = ${slip.periodId} FOR UPDATE`;
  const original = await tx.voucher.findUnique({
    where: { id: voucherId }, include: { lines: true, reversedBy: true },
  });
  if (!original || original.sourceType !== 'PAYROLL_SALARY' || original.sourceId !== slipId ||
      original.reversesVoucherId || !original.idempotencyKey.startsWith('HR-salary-')) mismatch();
  const key = 'HR-reverse-salary-' + original.id;
  const prior = original.reversedBy[0];
  if (prior) {
    if (prior.idempotencyKey !== key || prior.userId !== userId || prior.note !== note) mismatch();
    return { reversalId: prior.id, replay: true };
  }
  const period = await tx.payrollPeriod.findUnique({ where: { id: slip.periodId } });
  if (slip.status !== 'PAID' || slip.voucherId !== original.id || !period ||
      !['PAID','FINALIZED'].includes(period.status)) mismatch();
  const advances = await tx.salaryAdvance.findMany({ where: { payrollSlipId: slipId } });
  if (advances.some(a => a.status !== 'DEDUCTED' || a.employeeId !== slip.employeeId)) mismatch();
  const recovered = advances.reduce((sum, a) => sum + a.amount, 0);
  const amount = slip.netPayable;
  const lines = original.lines;
  const expense = lines.find(l => l.account === 'OPERATING_EXPENSE');
  const recovery = lines.find(l => l.account === 'STAFF_ADVANCE');
  const cash = lines.find(l => l.account === 'CASH' || l.account === 'BANK');
  if (![amount,recovered,amount+recovered].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !expense || expense.amount !== amount + recovered || expense.treasuryAccountId ||
      (recovered ? recovery?.amount !== -recovered || recovery.treasuryAccountId : !!recovery) ||
      lines.length !== 1 + Number(amount > 0) + Number(recovered > 0) ||
      lines.some(l => l.customerId) || lines.reduce((sum,l) => sum+l.amount,0) !== 0) mismatch();
  const movements = await tx.treasuryTransaction.findMany({ where: { voucherId } });
  if (amount > 0) {
    const movement = movements[0];
    if (!cash?.treasuryAccountId || cash.amount !== -amount || movements.length !== 1 ||
        movement.type !== 'EXPENSE' || movement.amount !== amount || movement.targetAccountId ||
        movement.transactionNumber !== original.idempotencyKey ||
        movement.sourceAccountId !== cash.treasuryAccountId) mismatch();
  } else if (!recovered || cash || movements.length) mismatch();

  const reversal = await tx.voucher.create({
    data: {
      sourceType: 'PAYROLL_SALARY', sourceId: slipId, userId, note,
      idempotencyKey: key, reversesVoucherId: original.id,
      lines: { create: lines.map(l => ({
        account: l.account, amount: -l.amount, treasuryAccountId: l.treasuryAccountId,
      })) },
    },
  });
  if (amount > 0 && cash?.treasuryAccountId) {
    const credit = await tx.treasuryAccount.updateMany({
      where: { id: cash.treasuryAccountId, isActive: true },
      data: { balance: { increment: amount } },
    });
    if (credit.count !== 1) mismatch();
    await tx.treasuryTransaction.create({
      data: {
        type: 'DEPOSIT', targetAccountId: cash.treasuryAccountId, amount,
        transactionNumber: key, voucherId: reversal.id, description: 'برگشت حقوق ' + slipId + ' • ' + note,
      },
    });
  }
  // The slip is still finalized. Keep advances allocated to it so no second slip
  // can deduct them. The negative voucher cancels their financial recovery.
  await tx.payrollSlip.update({
    where: { id: slipId },
    data: { status: 'CONFIRMED', paidAt: null, voucherId: null, paymentReference: null },
  });
  await tx.payrollPeriod.update({ where: { id: slip.periodId }, data: { status: 'FINALIZED' } });
  await tx.auditLog.create({ data: {
    action: 'HR_SALARY_REVERSED', entity: 'PayrollSlip', entityId: slipId, userId,
    oldData: { voucherId, status: slip.status, periodStatus: period.status, reference: slip.paymentReference },
    newData: { reversalId: reversal.id, reason: note, amount, recovered, advanceIds: advances.map(a=>a.id) },
  } });
  return { reversalId: reversal.id, replay: false };
}
