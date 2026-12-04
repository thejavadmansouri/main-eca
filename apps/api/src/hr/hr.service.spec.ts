import { HrDocumentsService } from './hr-documents.service';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HrService } from './hr.service';

describe('HrService', () => {
  let service: HrService;

  const mockDepartment = {
    id: 'dep-1',
    name: 'واحد فنی و مهندسی',
    code: 'DEP-ENG',
    description: 'طراحی، تولید و پشتیبانی فنی',
  };

  const mockEmployee = {
    id: 'emp-1',
    personnelCode: 'EMP-1001',
    firstName: 'علی',
    lastName: 'رضایی',
    nationalId: '0012345678',
    mobile: '09120000000',
    maritalStatus: 'MARRIED',
    childrenCount: 2,
    jobTitle: 'کارشناس ارشد تولید',
    departmentId: 'dep-1',
    contracts: [
      {
        id: 'cnt-1',
        contractNumber: 'CNT-1403-01',
        employeeId: 'emp-1',
        baseDailySalary: 3000000, // ۳ میلیون ریال روزانه
        baseMonthlySalary: 90000000, // ۹۰ میلیون ریال ماهانه
        housingAllowance: 9000000, // ۹ میلیون ریال
        groceryAllowance: 14000000, // ۱۴ میلیون ریال
        childAllowancePerChild: 7166184, // به ازای هر فرزند
        maritalAllowance: 5000000, // ۵ میلیون ریال
        specialAllowance: 10000000, // ۱۰ میلیون ریال
        isActive: true,
      },
    ],
  };

  const mockPeriod = {
    id: 'period-1',
    year: 1403,
    month: 8,
    title: 'حقوق و دستمزد آبان ۱۴۰۳',
    status: 'DRAFT',
  };

  const mockPrisma = {
    department: {
      findMany: jest.fn().mockResolvedValue([mockDepartment]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'dep-new', ...args.data }),
        ),
    },
    employee: {
      findMany: jest.fn().mockResolvedValue([mockEmployee]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(mockEmployee),
      create: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'emp-new', ...args.data }),
        ),
    },
    employeeContract: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'cnt-new', ...args.data }),
        ),
      findUnique: jest.fn().mockResolvedValue({
        id: 'cnt-1',
        employeeId: 'emp-1',
        isActive: true,
        contractNumber: 'CNT-1403-01',
      }),
      update: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: args.where.id, ...args.data }),
        ),
      delete: jest.fn().mockResolvedValue({ id: 'cnt-1' }),
    },
    payrollPeriod: {
      findMany: jest.fn().mockResolvedValue([mockPeriod]),
      findUnique: jest.fn().mockResolvedValue(mockPeriod),
      create: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'period-new', ...args.data }),
        ),
      update: jest.fn().mockResolvedValue(mockPeriod),
    },
    payrollSetting: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'rate-1', ...args.create }),
        ),
    },
    payrollSlip: {
      upsert: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'slip-1', ...args.create }),
        ),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    salaryAdvance: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'adv-new', ...args.data }),
        ),
      update: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: args.where.id, ...args.data }),
        ),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    employeeLeave: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: 'leave-new', ...args.data }),
        ),
      update: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: args.where.id, ...args.data }),
        ),
      delete: jest.fn().mockResolvedValue({ id: 'leave-1' }),
    },
  } as any;

  // تراکنش آرایه‌ای و تعاملی — کافی برای تست‌های واحد.
  mockPrisma.$transaction = jest.fn((arg: any) =>
    Array.isArray(arg) ? Promise.all(arg) : arg(mockPrisma),
  );

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HrService,
        { provide: HrDocumentsService, useValue: {} },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<HrService>(HrService);
    jest.clearAllMocks();
    // پیش‌فرض: حسابی به پروندهٔ پرسنلی متصل نیست (تست‌های سلف‌سرویس خودشان مقدار می‌دهند).
    mockPrisma.employee.findFirst.mockResolvedValue(null);
  });

  it('clips approved leave at the Persian month boundary and includes hourly leave', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1405,
      month: 9,
    });
    mockPrisma.employeeLeave.findMany.mockResolvedValueOnce([
      {
        leaveType: 'DAILY',
        startDate: new Date('2026-11-21'),
        endDate: new Date('2026-11-23'),
      },
      {
        leaveType: 'HOURLY',
        startDate: new Date('2026-11-25'),
        endDate: new Date('2026-11-25'),
        hours: 2,
      },
    ]);
    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(mockPrisma.employeeLeave.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          employeeId: 'emp-1',
          status: 'APPROVED',
          startDate: { lt: new Date('2026-12-22') },
          endDate: { gte: new Date('2026-11-22') },
        },
      }),
    );
    expect(slip.leaveDays).toBe(2.25);
  });

  it('باید لیست دپارتمان‌ها و ساختار سازمانی را برگرداند', async () => {
    mockPrisma.department.findMany.mockResolvedValue([mockDepartment]);
    const deps = await service.getDepartments();
    expect(deps).toHaveLength(1);
    expect(deps[0].name).toBe('واحد فنی و مهندسی');
  });

  it('باید کارمند جدید را با اعتبارسنجی ثبت نماید', async () => {
    mockPrisma.employee.findFirst.mockResolvedValue(null);
    mockPrisma.employee.create.mockResolvedValue(mockEmployee);

    const emp = await service.createEmployee({
      personnelCode: 'EMP-1001',
      firstName: 'علی',
      lastName: 'رضایی',
      nationalId: '0012345678',
      mobile: '09120000000',
      jobTitle: 'کارشناس ارشد تولید',
    });

    expect(emp.personnelCode).toBe('EMP-1001');
    expect(mockPrisma.employee.create).toHaveBeenCalled();
  });

  it('باید فیش حقوقی را مطابق با قانون کار ایران دقیق محاسبه کند', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValue(mockPeriod);
    mockPrisma.employee.findUnique.mockResolvedValue(mockEmployee);
    mockPrisma.payrollSlip.findMany.mockResolvedValue([]);

    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      overtimeHours: 20, // ۲۰ ساعت اضافه کاری
    });

    // ۱. کارکرد پایه ۳۰ روز * ۳ میلیون = ۹۰ میلیون
    expect(slip.baseSalaryEarned).toBe(90000000);
    // ۲. حق مسکن و بن خواربار کامل
    expect(slip.housingAllowance).toBe(9000000);
    expect(slip.groceryAllowance).toBe(14000000);
    // ۳. حق اولاد برای ۲ فرزند: ۲ * ۷۱۶۶۱۸۴ = ۱۴۳۳۲۳۶۸
    expect(slip.childAllowance).toBe(14332368);
    // ۴. حق عائله‌مندی برای فرد متأهل
    expect(slip.maritalAllowance).toBe(5000000);
    // ۵. نرخ اضافه‌کاری: (۹۰ میلیون / ۲۲۰) * ۱.۴ * ۲۰ = ۱۱۴۵۴۵۴۵ ریال
    expect(slip.overtimePay).toBeGreaterThan(11000000);
    // ۶. بیمه کارگری ۷٪ و بیمه کارفرما ۲۳٪
    expect(slip.workerInsurance).toBeGreaterThan(0);
    expect(slip.employerInsurance).toBeGreaterThan(slip.workerInsurance * 3);
    // ۷. خالص پرداختی = ناخالص منهای کسورات
    expect(slip.netPayable).toBe(slip.totalGrossSalary - slip.totalDeductions);
    expect(slip.totalEmployerCost).toBe(
      slip.totalGrossSalary + slip.employerInsurance,
    );
  });

  // ───────────────────────── محدودهٔ دسترسی مرخصی و مساعده ─────────────────────────
  const staffActor = { userId: 'user-staff', role: 'STAFF', permissions: [] };
  const viewerActor = {
    userId: 'user-mgr',
    role: 'MANAGER',
    permissions: ['hr:view'],
  };
  const hrManagerActor = {
    userId: 'user-hr',
    role: 'MANAGER',
    permissions: ['hr:manage'],
  };

  it('مرخصی: کارمند بدون مجوز فقط رکورد خودش را می‌بیند (فیلتر ورودی نادیده گرفته می‌شود)', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });

    await service.getLeaves({ employeeId: 'emp-other' }, staffActor);

    expect(mockPrisma.employeeLeave.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { employeeId: 'emp-self' } }),
    );
  });

  it('مرخصی: دارندهٔ hr:view می‌تواند فیلتر پرسنل دلخواه بگذارد', async () => {
    await service.getLeaves({ employeeId: 'emp-other' }, viewerActor);

    expect(mockPrisma.employeeLeave.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { employeeId: 'emp-other' } }),
    );
  });

  it('مرخصی: درخواست کارمند برای شخص دیگر به پروندهٔ خودش تبدیل می‌شود', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });

    await service.createLeave(
      {
        employeeId: 'emp-other',
        leaveType: 'DAILY',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
      },
      staffActor,
    );

    expect(mockPrisma.employeeLeave.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          employeeId: 'emp-self',
          status: 'PENDING',
        }),
      }),
    );
  });

  it('مرخصی: کارمند نمی‌تواند درخواست دیگران را حذف کند', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });
    mockPrisma.employeeLeave.findUnique.mockResolvedValueOnce({
      id: 'leave-x',
      employeeId: 'emp-other',
      status: 'PENDING',
    });

    await expect(
      service.deleteLeave('leave-x', staffActor),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(mockPrisma.employeeLeave.delete).not.toHaveBeenCalled();
  });

  it('مرخصی: کارمند می‌تواند درخواست خودش را حذف کند', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });
    mockPrisma.employeeLeave.findUnique.mockResolvedValueOnce({
      id: 'leave-x',
      employeeId: 'emp-self',
      status: 'PENDING',
    });

    await service.deleteLeave('leave-x', staffActor);

    expect(mockPrisma.employeeLeave.delete).toHaveBeenCalledWith({
      where: { id: 'leave-x' },
    });
  });

  it('مرخصی: ماندهٔ مرخصی دیگران برای کارمند ممنوع است', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });

    await expect(
      service.getLeaveBalance('emp-other', staffActor),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('کاربر بدون پروندهٔ پرسنلی به داده‌های سلف‌سرویس دسترسی ندارد', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce(null);

    await expect(service.getLeaves({}, staffActor)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('مساعده: کارمند فقط مساعدهٔ خودش را می‌بیند', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });

    await service.getSalaryAdvances({ employeeId: 'emp-other' }, staffActor);

    expect(mockPrisma.salaryAdvance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { employeeId: 'emp-self' } }),
    );
  });

  it('مساعده: درخواست کارمند در وضعیت PENDING و بدون تأییدکننده ثبت می‌شود', async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ id: 'emp-self' });

    await service.createSalaryAdvance(
      {
        employeeId: 'emp-other',
        amount: 1000,
        periodYear: 1405,
        periodMonth: 8,
      },
      staffActor,
    );

    expect(mockPrisma.salaryAdvance.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          employeeId: 'emp-self',
          status: 'PENDING',
          approvedById: null,
          approvedAt: null,
          paidDate: null,
        }),
      }),
    );
  });

  it('مساعده: دارندهٔ hr:manage می‌تواند برای دیگران به‌صورت تأییدشده ثبت کند', async () => {
    await service.createSalaryAdvance(
      { employeeId: 'emp-1', amount: 1000, periodYear: 1405, periodMonth: 8 },
      hrManagerActor,
    );

    expect(mockPrisma.salaryAdvance.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          employeeId: 'emp-1',
          status: 'APPROVED',
          approvedById: 'user-hr',
        }),
      }),
    );
  });

  // ───────────────────────── یکپارچگی احکام و فیش‌های پرداخت‌شده ─────────────────────────

  it('حکم جدید و غیرفعال‌سازی احکام قبلی در یک تراکنش انجام می‌شود', async () => {
    mockPrisma.employeeContract.findUnique.mockResolvedValueOnce(null);

    const created = await service.createContract({
      employeeId: 'emp-1',
      contractNumber: 'CNT-NEW-1',
      startDate: '2026-12-01',
      baseDailySalary: 3000000,
      baseMonthlySalary: 90000000,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.employeeContract.updateMany).toHaveBeenCalledWith({
      where: { employeeId: 'emp-1', isActive: true },
      data: { isActive: false },
    });
    expect(mockPrisma.employeeContract.create).toHaveBeenCalled();
    expect(created).toEqual(expect.objectContaining({ id: 'cnt-new' }));
  });

  it('حکم فعال را نمی‌توان حذف کرد', async () => {
    mockPrisma.employeeContract.findUnique.mockResolvedValueOnce({
      id: 'cnt-1',
      employeeId: 'emp-1',
      isActive: true,
    });

    await expect(service.deleteContract('cnt-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(mockPrisma.employeeContract.delete).not.toHaveBeenCalled();
  });

  it('حکم غیرفعال (سابقه) قابل حذف است', async () => {
    mockPrisma.employeeContract.findUnique.mockResolvedValueOnce({
      id: 'cnt-old',
      employeeId: 'emp-1',
      isActive: false,
    });

    await service.deleteContract('cnt-old');

    expect(mockPrisma.employeeContract.delete).toHaveBeenCalledWith({
      where: { id: 'cnt-old' },
    });
  });

  it('فیش پرداخت‌شده دوباره محاسبه نمی‌شود', async () => {
    mockPrisma.payrollSlip.findUnique.mockResolvedValueOnce({ status: 'PAID' });

    await expect(
      service.calculatePayrollSlip({ periodId: 'period-1', employeeId: 'emp-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockPrisma.payrollSlip.upsert).not.toHaveBeenCalled();
  });

  it('محاسبهٔ دسته‌ای فیش‌های پرداخت‌شده را دست نمی‌زند', async () => {
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      { id: 'emp-1' },
      { id: 'emp-2' },
    ]);
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([
      { employeeId: 'emp-1' },
    ]);

    const result = await service.batchCalculatePayroll('period-1', 30);

    expect(mockPrisma.payrollSlip.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.payrollSlip.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          periodId_employeeId: { periodId: 'period-1', employeeId: 'emp-2' },
        },
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({ count: 1, skipped: 1 }),
    );
  });

  // ───────────────────────── نرخ‌های قانونی و کسورات ─────────────────────────

  it('سقف بیمه از ۷ برابر حداقل دستمزد قانونی می‌آید، نه دستمزد فرد', async () => {
    mockPrisma.payrollSetting.findUnique.mockResolvedValueOnce({
      year: 1403,
      minimumDailyWage: 500000,
      taxExemptionMonthly: 0,
      taxBrackets: [{ upTo: null, rate: 0.1 }],
    });

    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
    });

    const ceiling = 500000 * 7 * 30; // ۱۰۵ میلیون ریال
    expect(slip.workerInsurance).toBe(Math.round(ceiling * 0.07));
    expect(slip.employerInsurance).toBe(Math.round(ceiling * 0.23));
    expect(slip.incomeTax).toBe(
      Math.round((slip.totalGrossSalary - slip.workerInsurance) * 0.1),
    );
  });

  it('غیبت از کارکرد کسر می‌شود و مزایا به نسبت آن پرداخت می‌شوند', async () => {
    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      absenceDays: 2,
    });

    // ۲۸ روز کارکرد: ۳ میلیون × ۲۸
    expect(slip.baseSalaryEarned).toBe(84000000);
    // حق مسکن هم به نسبت ۲۸/۳۰
    expect(slip.housingAllowance).toBe(8400000);
    expect(slip.groceryAllowance).toBe(13066667);
  });

  it('مرخصی بدون حقوق تأییدشده هم از کارکرد کسر می‌شود', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1405,
      month: 9,
    });
    // این mock برای هر دو فراخوانی approvedLeaveDays استفاده می‌شود.
    mockPrisma.employeeLeave.findMany.mockResolvedValue([
      {
        leaveType: 'UNPAID',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-03T00:00:00.000Z'),
        hours: 0,
      },
    ]);

    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
    });

    expect(slip.baseSalaryEarned).toBe(81000000); // ۲۷ روز
    expect(slip.leaveDays).toBe(3); // سه روز در فیلد اطلاعاتی مرخصی
    mockPrisma.employeeLeave.findMany.mockResolvedValue([]);
  });

  it('ماندهٔ مرخصی فقط مرخصی‌های همان سال را می‌شمارد', async () => {
    const balance = await service.getLeaveBalance(
      'emp-1',
      { userId: 'user-hr', role: 'MANAGER', permissions: ['hr:view'] },
      '1405',
    );

    expect(balance.year).toBe(1405);
    expect(balance.usedDays).toBe(0);
    expect(mockPrisma.employeeLeave.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employeeId: 'emp-1',
          status: 'APPROVED',
          startDate: { lt: expect.any(Date) },
          endDate: { gte: expect.any(Date) },
        }),
      }),
    );
  });
});
