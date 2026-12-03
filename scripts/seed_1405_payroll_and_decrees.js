const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const PERSIAN_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
];

async function seed1405() {
  console.log('=== SEEDING YEAR 1405 PAYROLL PERIODS & CONTRACTS ===');

  // ۱. ساخت دوره‌های ۱۲ گانه سال ۱۴۰۵
  console.log('\n1. Creating 12 Monthly Payroll Periods for Year 1405...');
  const periodIds = {};
  for (let m = 1; m <= 12; m++) {
    const monthName = PERSIAN_MONTHS[m - 1];
    const title = `حقوق و دستمزد ${monthName} ۱۴۰۵`;
    const status = m < 8 ? 'FINALIZED' : m === 8 ? 'CALCULATED' : 'DRAFT';

    const p = await prisma.payrollPeriod.upsert({
      where: {
        year_month: {
          year: 1405,
          month: m,
        },
      },
      create: {
        year: 1405,
        month: m,
        title,
        status,
        createdAt: new Date('2026-03-21T00:00:00.000Z'),
      },
      update: {
        title,
        status,
      },
    });
    periodIds[m] = p.id;
    console.log(`✓ Period [${m}]: ${title} (${status})`);
  }

  // ۲. به‌روزرسانی احکام کارگزینی پرسنل به سال ۱۴۰۵
  console.log('\n2. Upgrading Employee Contracts to Year 1405 Statutory Standards...');
  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    include: { department: true },
  });

  console.log(`Found ${employees.length} active employees.`);

  const active1405PeriodId = periodIds[8]; // آبان ۱۴۰۵

  for (const emp of employees) {
    // تعیین دستمزد بر اساس رده شغلی پرسنل در سال ۱۴۰۵
    let baseDaily = 3850000; // حداقل قانون کار روزانه ۳۸۵ هزار تومان
    let responsibility = 0;
    let special = 0;

    const title = (emp.jobTitle || '').toLowerCase();
    const dep = (emp.department?.name || '').toLowerCase();

    if (title.includes('مدیر') || dep.includes('مدیریت') || dep.includes('مالی')) {
      baseDaily = 6500000;
      responsibility = 25000000; // ۲.۵ میلیون تومان حق سرپرستی
      special = 20000000;
    } else if (title.includes('cnc') || title.includes('برش') || title.includes('ارشد') || title.includes('فروش')) {
      baseDaily = 4800000;
      responsibility = 12000000;
      special = 15000000;
    } else {
      baseDaily = 3850000;
      special = 8000000;
    }

    const baseMonthly = Math.round(baseDaily * 30);
    const housing = 12000000; // ۱.۲ میلیون تومان مصوب ۱۴۰۵
    const grocery = 18000000; // ۱.۸ میلیون تومان بن کارگری ۱۴۰۵
    const childAllowancePerChild = 11550000; // ۱.۱۵۵ میلیون تومان طبق ماده ۸۶ تأمین اجتماعی
    const maritalAllowance = emp.maritalStatus === 'MARRIED' ? 6500000 : 0; // ۶۵۰ هزار تومان
    const seniority = 3000000; // ۳۰۰ هزار تومان پایه سنوات

    const contractNumber = `DEC-1405-${emp.personnelCode}`;
    const decreeTitle = `حکم کارگزینی برقراری حقوق و افزایش سالانه مصوب ۱۴۰۵ — ${emp.jobTitle}`;

    // غیرفعال کردن احکام قبلی و ثبت حکم فعال ۱۴۰۵
    await prisma.employeeContract.updateMany({
      where: { employeeId: emp.id },
      data: { isActive: false },
    });

    const contract = await prisma.employeeContract.create({
      data: {
        contractNumber,
        employeeId: emp.id,
        contractType: 'FIXED_TERM',
        decreeType: 'ANNUAL_INCREASE',
        decreeTitle,
        startDate: new Date('2026-03-21T00:00:00.000Z'), // 1405/01/01
        endDate: new Date('2027-03-20T00:00:00.000Z'), // 1405/12/29
        issueDate: new Date('2026-03-21T00:00:00.000Z'),
        baseDailySalary: baseDaily,
        baseMonthlySalary: baseMonthly,
        housingAllowance: housing,
        groceryAllowance: grocery,
        childAllowancePerChild,
        maritalAllowance,
        seniorityAllowance: seniority,
        responsibilityAllowance: responsibility,
        specialAllowance: special,
        educationDegree: 'کارشناسی',
        notes: 'حکم کارگزینی مصوب سال ۱۴۰۵ بر اساس ضوابط شورای عالی کار و مقررات سازمان تأمین اجتماعی',
        isActive: true,
      },
    });

    console.log(`✓ Upgraded Decree for ${emp.firstName} ${emp.lastName} (${emp.personnelCode}) -> Base: ${baseMonthly.toLocaleString('fa-IR')} Rials`);

    // ۳. صدور فیش حقوقی برای آبان ۱۴۰۵
    const workingDays = 30;
    const overtimeHours = emp.jobTitle.includes('برش') || emp.jobTitle.includes('CNC') ? 24 : 12;
    const childTotal = (emp.childrenCount || 0) * childAllowancePerChild;
    const maritalTotal = maritalAllowance;

    const hourlyRate = baseMonthly / 220;
    const overtimePay = Math.round(overtimeHours * hourlyRate * 1.4);

    const totalGross =
      baseMonthly +
      housing +
      grocery +
      childTotal +
      maritalTotal +
      seniority +
      responsibility +
      special +
      overtimePay;

    // مشمول بیمه (حق اولاد معاف از بیمه طبق ماده ۸۶ تأمین اجتماعی است)
    const insurableEarnings = totalGross - childTotal;
    const workerInsurance = Math.round(insurableEarnings * 0.07);
    const employerInsurance = Math.round(insurableEarnings * 0.23);

    // مالیات بر حقوق سال ۱۴۰۵ (معافیت ماهانه ۱۸۰ میلیون ریال معادل ۱۸ میلیون تومان)
    const monthlyTaxExemption = 180000000;
    const taxableEarnings = Math.max(0, totalGross - workerInsurance - monthlyTaxExemption);
    const incomeTax = taxableEarnings > 0 ? Math.round(taxableEarnings * 0.1) : 0;

    const totalDeductions = workerInsurance + incomeTax;
    const netPayable = totalGross - totalDeductions;
    const totalEmployerCost = totalGross + employerInsurance;

    await prisma.payrollSlip.upsert({
      where: {
        periodId_employeeId: {
          periodId: active1405PeriodId,
          employeeId: emp.id,
        },
      },
      create: {
        periodId: active1405PeriodId,
        employeeId: emp.id,
        workingDays,
        overtimeHours,
        delayHours: 0,
        leaveDays: 0,
        absenceDays: 0,
        baseSalaryEarned: baseMonthly,
        housingAllowance: housing,
        groceryAllowance: grocery,
        childAllowance: childTotal,
        maritalAllowance: maritalTotal,
        overtimePay,
        bonusAndPerks: seniority + responsibility + special,
        totalGrossSalary: totalGross,
        workerInsurance,
        employerInsurance,
        incomeTax,
        loanDeductions: 0,
        otherDeductions: 0,
        totalDeductions,
        netPayable,
        totalEmployerCost,
        status: 'CONFIRMED',
      },
      update: {
        workingDays,
        overtimeHours,
        baseSalaryEarned: baseMonthly,
        housingAllowance: housing,
        groceryAllowance: grocery,
        childAllowance: childTotal,
        maritalAllowance: maritalTotal,
        overtimePay,
        bonusAndPerks: seniority + responsibility + special,
        totalGrossSalary: totalGross,
        workerInsurance,
        employerInsurance,
        incomeTax,
        totalDeductions,
        netPayable,
        totalEmployerCost,
        status: 'CONFIRMED',
      },
    });
  }

  // به‌روزرسانی آمار دوره آبان ۱۴۰۵
  const slips = await prisma.payrollSlip.findMany({ where: { periodId: active1405PeriodId } });
  const totalGrossPay = slips.reduce((sum, s) => sum + s.totalGrossSalary, 0);
  const totalNetPay = slips.reduce((sum, s) => sum + s.netPayable, 0);
  const totalWorkerInsurance = slips.reduce((sum, s) => sum + s.workerInsurance, 0);
  const totalEmployerInsurance = slips.reduce((sum, s) => sum + s.employerInsurance, 0);
  const totalIncomeTax = slips.reduce((sum, s) => sum + s.incomeTax, 0);

  await prisma.payrollPeriod.update({
    where: { id: active1405PeriodId },
    data: {
      status: 'CALCULATED',
      totalGrossPay,
      totalNetPay,
      totalWorkerInsurance,
      totalEmployerInsurance,
      totalIncomeTax,
      slipsCount: slips.length,
    },
  });

  console.log('\n=== PERIOD 1405/08 (آبان ۱۴۰۵) SUMMARY ===');
  console.log(`Total Slips: ${slips.length}`);
  console.log(`Total Gross: ${totalGrossPay.toLocaleString('fa-IR')} Rials`);
  console.log(`Total Net: ${totalNetPay.toLocaleString('fa-IR')} Rials`);
  console.log(`Worker Insurance (7%): ${totalWorkerInsurance.toLocaleString('fa-IR')} Rials`);
  console.log(`Employer Insurance (23%): ${totalEmployerInsurance.toLocaleString('fa-IR')} Rials`);
  console.log(`Income Tax: ${totalIncomeTax.toLocaleString('fa-IR')} Rials`);
  console.log('\n✅ 1405 SEEDING COMPLETED SUCCESSFULLY!');
}

seed1405()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
