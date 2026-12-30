import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { HrService } from './hr.service';
import { HrSummaryService } from './hr-summary.service';

const url = process.env.CRM_DISPOSABLE_TEST_URL;
const suite = url?.match(
  /^postgresql:\/\/crmtest@127\.0\.0\.1:\d+\/crm_disposable$/,
)
  ? describe
  : describe.skip;
suite('payroll settlement on disposable PostgreSQL', () => {
  let db: PrismaService;
  beforeAll(() => {
    db = new PrismaClient({ datasourceUrl: url }) as PrismaService;
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  it('settles a zero slip and a positive slip once and balances both vouchers', async () => {
    const actor = { userId: randomUUID(), role: 'ADMIN', permissions: ['*'] };
    await db.user.create({ data: {
      id: actor.userId, username: randomUUID(), password: 'disabled', fullName: 'Manager', role: 'ADMIN',
    } });
    const hr = new HrService(db, {} as never);
    const summary = new HrSummaryService(db);
    const bank = await db.treasuryAccount.create({
      data: { name: randomUUID(), type: 'BANK', balance: 1000 },
    });
    const period = await db.payrollPeriod.create({
      data: {
        year: 1404,
        month: 3,
        title: 'isolated test',
        status: 'CALCULATED',
      },
    });
    const make = async (amount: number, advance: number) => {
      const emp = await db.employee.create({
        data: {
          personnelCode: randomUUID(),
          firstName: 'Test',
          lastName: 'Only',
          nationalId: randomUUID(),
          mobile: '00000000000',
          jobTitle: 'QA',
          iban: 'IR220121111111111111111111',
        },
      });
      return db.payrollSlip.create({
        data: {
          employeeId: emp.id,
          periodId: period.id,
          status: 'CONFIRMED',
          totalGrossSalary: amount + advance,
          bonusAndPerks: 100,
          totalDeductions: advance,
          loanDeductions: advance,
          netPayable: amount,
        },
      });
    };
    const zero = await make(0, 200),
      positive = await make(300, 0);
    await db.salaryAdvance.create({
      data: {
        employeeId: zero.employeeId,
        amount: 200,
        status: 'DEDUCTED',
        periodYear: 1404,
        periodMonth: 3,
        payrollSlipId: zero.id,
      },
    });
    await expect(hr.generatePayaPaymentFile(period.id)).rejects.toThrow(
      'نهایی',
    );
    await hr.finalizePayrollPeriod(period.id);
    const exports = await Promise.allSettled([
      hr.generatePayaPaymentFile(period.id),
      hr.generatePayaPaymentFile(period.id),
    ]);
    const success = exports.find(result => result.status === 'fulfilled');
    if (!success || success.status !== 'fulfilled') throw new Error('Expected one export');
    const file = success.value;
    expect(exports.filter(r => r.status === 'rejected')).toHaveLength(1);
    expect(exports.find(r => r.status === 'rejected')).toMatchObject({
      reason: { status: 409, response: { error: 'PAYROLL_EXPORT_OVERLAP', repeatedCount: 1 } },
    });
    expect(file.recordCount).toBe(1);
    expect(file.totalAmount).toBe(300);
    const audit = await db.auditLog.findFirstOrThrow({where:{entityId:period.id,action:'HR_PAYA_EXPORT'}});
    expect(file.fileName).toContain(audit.id);
    const repeat = await hr.generatePayaPaymentFile(period.id, undefined, audit.id);
    expect(repeat.fileName).not.toBe(file.fileName);
    expect(repeat.csvContent).toBe(file.csvContent);
    await expect(hr.generatePayaPaymentFile(period.id, undefined, audit.id)).rejects.toMatchObject({ status: 409 });
    expect(await db.auditLog.count({where:{entityId:period.id,action:'HR_PAYA_EXPORT'}})).toBe(2);
    await summary.paySalary(actor, zero.id);
    expect(
      await db.treasuryTransaction.count({
        where: { sourceAccountId: bank.id },
      }),
    ).toBe(0);
    expect(
      (await db.payrollPeriod.findUniqueOrThrow({ where: { id: period.id } }))
        .status,
    ).toBe('FINALIZED');
    await Promise.all([
      summary.paySalary(actor, positive.id, bank.id),
      summary.paySalary(actor, positive.id, bank.id),
    ]);
    expect(
      (await db.treasuryAccount.findUniqueOrThrow({ where: { id: bank.id } }))
        .balance,
    ).toBe(700);
    expect(
      await db.treasuryTransaction.count({
        where: { sourceAccountId: bank.id },
      }),
    ).toBe(1);
    expect(
      (await db.payrollPeriod.findUniqueOrThrow({ where: { id: period.id } }))
        .status,
    ).toBe('PAID');
    expect((await db.payrollSlip.findUniqueOrThrow({where:{id:positive.id}})).bonusAndPerks).toBe(100);
    await expect(hr.generatePayaPaymentFile(period.id)).rejects.toThrow();
    const vouchers = await db.voucher.findMany({
      where: {
        sourceType: 'PAYROLL_SALARY',
        sourceId: { in: [zero.id, positive.id] },
      },
      include: { lines: true },
    });
    expect(vouchers).toHaveLength(2);
    for (const v of vouchers)
      expect(v.lines.reduce((sum, l) => sum + l.amount, 0)).toBe(0);
    const original = vouchers.find(v => v.sourceId === positive.id)!;
    const recovery = vouchers.find(v => v.sourceId === zero.id)!;
    const reverse = () => summary.reverseSalaryPayment(actor, positive.id, original.id, 'returned in full');
    await expect(summary.reverseSalaryPayment(
      { ...actor, role: 'STAFF', permissions: ['treasury:payroll_pay'] },
      positive.id, original.id, 'returned in full',
    )).rejects.toMatchObject({status:403});
    await expect(summary.reverseSalaryPayment(actor, positive.id, recovery.id, 'wrong voucher'))
      .rejects.toMatchObject({status:409});
    await db.treasuryAccount.update({where:{id:bank.id},data:{isActive:false}});
    await expect(reverse()).rejects.toMatchObject({status:409});
    expect(await db.voucher.count({where:{reversesVoucherId:original.id}})).toBe(0);
    await db.treasuryAccount.update({where:{id:bank.id},data:{isActive:true}});
    const both = await Promise.all([reverse(),reverse()]);
    expect(both[0].reversalId).toBe(both[1].reversalId);
    expect(both.filter(r=>r.replay)).toHaveLength(1);
    const balance = async () => (await db.treasuryAccount.findUniqueOrThrow({where:{id:bank.id}})).balance;
    expect(await balance()).toBe(1000);
    expect(await db.treasuryTransaction.count({where:{targetAccountId:bank.id}})).toBe(1);
    expect(await db.auditLog.count({where:{action:'HR_SALARY_REVERSED',entityId:positive.id}})).toBe(1);
    const reversed = await db.voucher.findUniqueOrThrow({
      where:{id:both[0].reversalId},include:{lines:true},
    });
    for (const line of original.lines) expect(reversed.lines).toContainEqual(expect.objectContaining({
      account:line.account, amount:-line.amount, treasuryAccountId:line.treasuryAccountId,
    }));
    const reopened = await db.payrollSlip.findUniqueOrThrow({where:{id:positive.id},include:{period:true}});
    expect(reopened).toMatchObject({status:'CONFIRMED',paidAt:null,voucherId:null,period:{status:'FINALIZED'}});
    await expect(summary.paySalary(actor,positive.id,bank.id)).rejects.toMatchObject({status:409});
    await expect(summary.paySalary(actor,positive.id,bank.id,undefined,positive.updatedAt.toISOString()))
      .rejects.toMatchObject({status:409});
    const repaid = await summary.paySalary(actor,positive.id,bank.id,'new',reopened.updatedAt.toISOString());
    expect(repaid.voucherId).not.toBe(original.id);
    expect((await reverse()).replay).toBe(true);
    expect(await balance()).toBe(700);
    await summary.reverseSalaryPayment(actor,zero.id,recovery.id,'undo recovery');
    const zeroAgain = await db.payrollSlip.findUniqueOrThrow({where:{id:zero.id},include:{advances:true}});
    expect(zeroAgain.advances).toHaveLength(1);
    expect(zeroAgain.advances[0].status).toBe('DEDUCTED');
    await summary.paySalary(actor,zero.id,undefined,undefined,zeroAgain.updatedAt.toISOString());
    expect(await balance()).toBe(700);
    expect((await db.payrollPeriod.findUniqueOrThrow({where:{id:period.id}})).status).toBe('PAID');
  }, 30000);

  it('posts one balanced advance and one debit on concurrent retries', async () => {
    const actor = { userId: randomUUID(), role: 'ADMIN', permissions: ['*'] };
    await db.user.create({ data: {
      id: actor.userId, username: randomUUID(), password: 'disabled', fullName: 'Test', role: 'ADMIN',
    } });
    const summary = new HrSummaryService(db);
    const bank = await db.treasuryAccount.create({
      data: { name: randomUUID(), type: 'BANK', balance: 1000 },
    });
    const employee = await db.employee.create({ data: {
      personnelCode: randomUUID(), firstName: 'Test', lastName: 'Only',
      nationalId: randomUUID(), mobile: '00000000001', jobTitle: 'QA',
    } });
    const advance = await db.salaryAdvance.create({data:{
      employeeId: employee.id, amount: 150, status: 'APPROVED', periodYear: 1404, periodMonth: 4,
    }});
    const dto = { treasuryAccountId: bank.id, idempotencyKey: randomUUID() };
    const pay = () => summary.markAdvancePaid(actor, advance.id, dto);
    const both = await Promise.all([pay(), pay()]);
    expect(both.filter(r => r.deduplicated)).toHaveLength(1);
    await expect(summary.markAdvancePaid(actor, advance.id, {
      ...dto, idempotencyKey: randomUUID(),
    })).rejects.toMatchObject({ status: 409 });
    expect((await db.treasuryAccount.findUniqueOrThrow({where:{id:bank.id}})).balance).toBe(850);
    expect(await db.treasuryTransaction.count({where:{sourceAccountId:bank.id}})).toBe(1);
    const vouchers = await db.voucher.findMany({
      where: {sourceType:'PAYROLL_ADVANCE', sourceId: advance.id}, include:{ lines:true },
    });
    expect(vouchers).toHaveLength(1);
    expect(vouchers[0].lines.reduce((sum,line) => sum + line.amount, 0)).toBe(0);
    expect((await db.salaryAdvance.findUniqueOrThrow({where:{id:advance.id}})).status).toBe('PAID');
  }, 30000);
});
