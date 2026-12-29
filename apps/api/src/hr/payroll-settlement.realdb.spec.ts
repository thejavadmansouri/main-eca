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
    const file = await hr.generatePayaPaymentFile(period.id);
    expect(file.recordCount).toBe(1);
    expect(file.totalAmount).toBe(300);
    const audit = await db.auditLog.findFirstOrThrow({where:{entityId:period.id,action:'HR_PAYA_EXPORT'}});
    expect(file.fileName).toContain(audit.id);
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
  }, 30000);
});
