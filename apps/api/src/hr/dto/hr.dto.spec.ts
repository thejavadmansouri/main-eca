import { ValidationPipe } from '@nestjs/common';
import {
  BatchCalculateSlipsDto,
  CalculateSlipDto,
  CreateContractDto,
  CreateDepartmentDto,
  CreateEmployeeDto,
  CreateHrRulingTypeDto,
  CreateLeaveDto,
  CreatePayrollPeriodDto,
  CreateSalaryAdvanceDto,
  UpdateContractDto,
  UpdateDepartmentDto,
  UpdateEmployeeDto,
  UpdateLeaveStatusDto,
  UpdatePayrollSlipDto,
  UpdatePayrollSettingDto,
  UpdateSalaryAdvanceStatusDto,
} from './hr.dto';

/**
 * همان تنظیمات پایپ سراسری در `main.ts`.
 *
 * دلیل وجود این تست: با `whitelist + forbidNonWhitelisted`، هر فیلدی که
 * decorator اعتبارسنجی نداشته باشد از بدنه حذف نمی‌شود بلکه کل درخواست با
 * ۴۰۰ رد می‌شود. اگر decoratorهای یک DTO پاک شوند، همهٔ endpointهای HR
 * بی‌صدا از کار می‌افتند؛ این تست جلوی آن را می‌گیرد.
 */
const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
});

async function validate<T>(
  metatype: new () => T,
  body: Record<string, unknown>,
): Promise<T> {
  return (await pipe.transform(body, { metatype, type: 'body' })) as T;
}

async function expectRejected(
  metatype: new () => unknown,
  body: Record<string, unknown>,
): Promise<void> {
  await expect(validate(metatype, body)).rejects.toMatchObject({ status: 400 });
}

describe('HR DTO validation (global ValidationPipe)', () => {
  describe('پذیرش payloadهای واقعی رابط کاربری', () => {
    it('CreateDepartmentDto', async () => {
      const out = await validate(CreateDepartmentDto, {
        name: 'واحد فنی و مهندسی',
        code: 'DEP-ENG',
        description: 'طراحی و تولید',
        managerName: 'علی رضایی',
      });
      expect(out).toMatchObject({ code: 'DEP-ENG' });
    });

    it('UpdateDepartmentDto', async () => {
      const out = await validate(UpdateDepartmentDto, {
        managerName: 'سارا محمدی',
      });
      expect(out.managerName).toBe('سارا محمدی');
    });

    it('CreateEmployeeDto', async () => {
      const out = await validate(CreateEmployeeDto, {
        personnelCode: 'EMP-1001',
        firstName: 'علی',
        lastName: 'رضایی',
        nationalId: '0012345678',
        mobile: '09120000000',
        jobTitle: 'کارشناس تولید',
        departmentId: 'dep-1',
        gender: 'MALE',
        maritalStatus: 'MARRIED',
        childrenCount: 2,
        birthDate: '۱۳۷۰/۰۵/۱۴',
        hireDate: '2026-01-01',
      });
      expect(out).toMatchObject({
        personnelCode: 'EMP-1001',
        childrenCount: 2,
      });
    });

    it('UpdateEmployeeDto — همان بدنهٔ employee-dialog (شامل null و رشتهٔ خالی)', async () => {
      const out = await validate(UpdateEmployeeDto, {
        firstName: 'علی',
        lastName: 'رضایی',
        nationalId: '0012345678',
        birthCertificate: '',
        fatherName: '',
        birthDate: '۱۳۷۰/۰۵/۱۴',
        mobile: '09120000000',
        emergencyPhone: '',
        bloodType: 'O+',
        gender: 'MALE',
        militaryStatus: 'NOT_APPLICABLE',
        address: '',
        insuranceNumber: '',
        bankAccount: '',
        iban: '',
        maritalStatus: 'SINGLE',
        childrenCount: 0,
        jobTitle: 'کارشناس تولید',
        departmentId: null,
        notes: '',
      });
      expect(out.departmentId).toBeNull();
      expect(out.childrenCount).toBe(0);
    });

    it('CreateContractDto — همان بدنهٔ decree-dialog', async () => {
      const out = await validate(CreateContractDto, {
        contractNumber: 'CNT-1405-001',
        employeeId: '11111111-1111-1111-1111-111111111111',
        contractType: 'FIXED_TERM',
        decreeType: 'INITIAL',
        decreeTitle: 'حکم کارگزینی ۱۴۰۵',
        startDate: '2026-04-01',
        endDate: undefined,
        baseDailySalary: 3850000,
        baseMonthlySalary: 115500000,
        housingAllowance: 12000000,
        groceryAllowance: 18000000,
        childAllowancePerChild: 11550000,
        maritalAllowance: 6500000,
        seniorityAllowance: 3000000,
        responsibilityAllowance: 0,
        specialAllowance: 0,
        educationDegree: 'کارشناسی',
        notes: '',
      });
      expect(out).toMatchObject({
        contractNumber: 'CNT-1405-001',
        baseDailySalary: 3850000,
      });
    });

    it('UpdateContractDto', async () => {
      const out = await validate(UpdateContractDto, {
        contractNumber: 'DEC-1405-999',
        contractType: 'PERMANENT',
        decreeType: 'ANNUAL_INCREASE',
        baseMonthlySalary: 120000000,
        isActive: true,
      });
      expect(out.baseMonthlySalary).toBe(120000000);
      expect(out.contractNumber).toBe('DEC-1405-999');
    });

    it('CreateLeaveDto — روزانه', async () => {
      const out = await validate(CreateLeaveDto, {
        employeeId: '11111111-1111-1111-1111-111111111111',
        leaveType: 'DAILY',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-02T00:00:00.000Z',
        days: 2,
        reason: 'سفر خانوادگی',
      });
      expect(out.days).toBe(2);
    });

    it('CreateLeaveDto — ساعتی (days = 0 از رابط کاربری)', async () => {
      const out = await validate(CreateLeaveDto, {
        employeeId: '11111111-1111-1111-1111-111111111111',
        leaveType: 'HOURLY',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-01T00:00:00.000Z',
        hours: 3,
        days: 0,
      });
      expect(out).toMatchObject({ hours: 3, days: 0 });
    });

    it('UpdateLeaveStatusDto', async () => {
      const out = await validate(UpdateLeaveStatusDto, {
        status: 'APPROVED',
        managerNotes: 'تایید شد',
      });
      expect(out.status).toBe('APPROVED');
    });

    it('CreateSalaryAdvanceDto', async () => {
      const out = await validate(CreateSalaryAdvanceDto, {
        employeeId: '11111111-1111-1111-1111-111111111111',
        amount: 20000000,
        periodYear: 1405,
        periodMonth: 8,
        reason: 'هزینهٔ درمان',
        paymentMethod: 'CARD',
        trackingCode: 'TRX-1',
      });
      expect(out).toMatchObject({ amount: 20000000, periodYear: 1405 });
    });

    it('UpdateSalaryAdvanceStatusDto', async () => {
      const out = await validate(UpdateSalaryAdvanceStatusDto, {
        status: 'PAID',
        paidDate: '2026-11-20T00:00:00.000Z',
      });
      expect(out.status).toBe('PAID');
    });

    it('CalculateSlipDto / UpdatePayrollSlipDto / BatchCalculateSlipsDto / CreatePayrollPeriodDto', async () => {
      await expect(
        validate(CalculateSlipDto, {
          periodId: 'p-1',
          employeeId: 'e-1',
          workingDays: 30,
          overtimeHours: 12,
          bonusAndPerks: 5000000,
        }),
      ).resolves.toMatchObject({ overtimeHours: 12 });

      await expect(
        validate(UpdatePayrollSlipDto, {
          workingDays: 29,
          status: 'CONFIRMED',
        }),
      ).resolves.toMatchObject({ status: 'CONFIRMED' });

      await expect(
        validate(BatchCalculateSlipsDto, {
          periodId: 'p-1',
          defaultWorkingDays: 30,
        }),
      ).resolves.toMatchObject({ defaultWorkingDays: 30 });

      await expect(
        validate(CreatePayrollPeriodDto, {
          year: 1405,
          month: 8,
          title: 'آبان ۱۴۰۵',
        }),
      ).resolves.toMatchObject({ month: 8 });
    });
  });

  describe('رد مقادیر نامعتبر', () => {
    it('فیلد ناشناخته را رد می‌کند (پس هر فیلد جدید باید decorator بگیرد)', async () => {
      await expectRejected(CreateLeaveDto, {
        employeeId: 'e-1',
        leaveType: 'DAILY',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
        someNewField: 1,
      });
    });

    it('نوع مرخصی نامعتبر', async () => {
      await expectRejected(CreateLeaveDto, {
        employeeId: 'e-1',
        leaveType: 'FOO',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
      });
    });

    it('وضعیت نامعتبر مرخصی، مساعده و فیش حقوقی', async () => {
      await expectRejected(UpdateLeaveStatusDto, { status: 'FOO' });
      await expectRejected(UpdateSalaryAdvanceStatusDto, { status: 'FOO' });
      await expectRejected(UpdatePayrollSlipDto, { status: 'FOO' });
    });

    it('مبلغ منفی یا صفر مساعده', async () => {
      await expectRejected(CreateSalaryAdvanceDto, {
        employeeId: 'e-1',
        amount: 0,
        periodYear: 1405,
        periodMonth: 8,
      });
    });

    it('ماه خارج از بازهٔ ۱ تا ۱۲', async () => {
      await expectRejected(CreateSalaryAdvanceDto, {
        employeeId: 'e-1',
        amount: 1000,
        periodYear: 1405,
        periodMonth: 13,
      });
    });

    it('حقوق پایهٔ منفی در حکم', async () => {
      await expectRejected(CreateContractDto, {
        contractNumber: 'C-1',
        employeeId: 'e-1',
        startDate: '2026-04-01',
        baseDailySalary: -1,
        baseMonthlySalary: 1000,
      });
    });

    it('جنسیت نامعتبر در پرونده', async () => {
      await expectRejected(UpdateEmployeeDto, { gender: 'X' });
    });

    it('نرخ‌های حقوق: سال، درصدهای بیمه (۲۳٪/۷٪)، ضرایب و پله‌های معتبر پذیرفته می‌شوند', async () => {
      const out = await validate(UpdatePayrollSettingDto, {
        minimumDailyWage: 3850000,
        housingAllowanceDefault: 12000000,
        groceryAllowanceDefault: 18000000,
        childAllowancePerChildDefault: 11550000,
        maritalAllowanceDefault: 6500000,
        seniorityAllowanceDefault: 3000000,
        workerInsuranceRate: 0.07,
        employerInsuranceRate: 0.2,
        insuranceCeilingMultiplier: 7,
        childAllowanceExemptFromInsurance: true,
        standardWorkingDaysPerMonth: 30,
        monthlyWorkHours: 220,
        dailyWorkHours: 8,
        overtimeMultiplier: 1.4,
        holidayMultiplier: 1.4,
        nightShiftMultiplier: 0.35,
        annualLeaveEntitlementDays: 30,
        taxExemptionMonthly: 180000000,
        taxBrackets: [
          { upTo: 25000000, rate: 0.1 },
          { upTo: 50000000, rate: 0.15 },
          { upTo: null, rate: 0.2 },
        ],
      });
      expect(out.employerInsuranceRate).toBe(0.2);
      expect(out.taxBrackets).toHaveLength(3);
      expect(out.taxBrackets[2].upTo).toBeNull();
    });

    it('نرخ مالیات خارج از بازه یا پلهٔ بدون rate', async () => {
      await expectRejected(UpdatePayrollSettingDto, {
        minimumDailyWage: 3850000,
        taxExemptionMonthly: 180000000,
        taxBrackets: [{ upTo: null, rate: 1.5 }],
      });
      await expectRejected(UpdatePayrollSettingDto, {
        minimumDailyWage: 3850000,
        taxExemptionMonthly: 180000000,
        taxBrackets: [{ upTo: null }],
      });
      await expectRejected(UpdatePayrollSettingDto, {
        minimumDailyWage: 3850000,
        taxExemptionMonthly: 180000000,
        taxBrackets: [],
      });
    });

    it('CreateContractDto و CreateHrRulingTypeDto انواع سفارشی احکام و قراردادها را می‌پذیرند', async () => {
      const rulingOut = await validate(CreateHrRulingTypeDto, {
        code: 'PROJECT_BONUS',
        label: 'حکم پاداش پروژه‌ای',
        category: 'DECREE',
      });
      expect(rulingOut.code).toBe('PROJECT_BONUS');

      const contractOut = await validate(CreateContractDto, {
        contractNumber: 'DEC-1405-CUSTOM',
        employeeId: 'emp-1',
        contractType: 'SEASONAL_CUSTOM',
        decreeType: 'PROJECT_BONUS',
        customDecreeLabel: 'حکم پاداش پروژه‌ای',
        customContractLabel: 'قرارداد فصلی',
        startDate: '2026-04-01',
        baseDailySalary: 3850000,
        baseMonthlySalary: 115500000,
      });
      expect(contractOut.customDecreeLabel).toBe('حکم پاداش پروژه‌ای');
    });

    it('رد مقادیر منفی یا خارج از بازه در محاسبه و ویرایش فیش حقوقی (#16)', async () => {
      await expectRejected(CalculateSlipDto, {
        periodId: 'p-1',
        employeeId: 'e-1',
        workingDays: -1,
      });
      await expectRejected(CalculateSlipDto, {
        periodId: 'p-1',
        employeeId: 'e-1',
        workingDays: 32,
      });
      await expectRejected(CalculateSlipDto, {
        periodId: 'p-1',
        employeeId: 'e-1',
        overtimeHours: -5,
      });
      await expectRejected(UpdatePayrollSlipDto, {
        absenceDays: -2,
      });
      await expectRejected(UpdatePayrollSlipDto, {
        delayHours: -1,
      });
      await expectRejected(UpdatePayrollSlipDto, {
        loanDeductions: -100,
      });
      await expectRejected(UpdatePayrollSlipDto, {
        otherDeductions: -100,
      });
      await expectRejected(BatchCalculateSlipsDto, {
        periodId: 'p-1',
        defaultWorkingDays: 0,
      });
      await expectRejected(CreatePayrollPeriodDto, {
        year: 1405,
        month: 13,
      });
    });

    it('UpdatePayrollSettingDto کد و نام کارگاه تأمین اجتماعی را می‌پذیرد (#8)', async () => {
      const out = await validate(UpdatePayrollSettingDto, {
        minimumDailyWage: 3850000,
        taxExemptionMonthly: 180000000,
        taxBrackets: [{ upTo: null, rate: 0.1 }],
        taminWorkshopCode: '1234567890',
        taminWorkshopName: 'کارگاه صنایع چوب کاردو',
      });
      expect(out.taminWorkshopCode).toBe('1234567890');
      expect(out.taminWorkshopName).toBe('کارگاه صنایع چوب کاردو');
    });
  });
});
