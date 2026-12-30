import { HrDocumentsService } from './hr-documents.service';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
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
    isActive: true,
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
    $queryRaw: jest.fn().mockResolvedValue([]),
    auditLog: {
      create: jest.fn().mockResolvedValue({id:'export-1'}),
      findMany: jest.fn().mockResolvedValue([]),
    },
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
      update: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: args.where.id, ...args.data }),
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
      update: jest
        .fn()
        .mockImplementation((args) =>
          Promise.resolve({ id: args.where.id, ...args.data }),
        ),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    salaryAdvance: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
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
    employeeAttendance: { findMany: jest.fn().mockResolvedValue([]) },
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

  it('uses attendance only for omitted inputs and honors explicit zero', async () => {
    const row={workDate:new Date('2026-11-22'),status:'UNAUTHORIZED_ABSENCE',delayMinutes:30,overtimeMinutes:90};
    mockPrisma.employeeAttendance.findMany.mockResolvedValueOnce([row]).mockResolvedValueOnce([row]);
    const input={periodId:'period-1',employeeId:'emp-1'};
    expect(await service.calculatePayrollSlip(input)).toMatchObject({overtimeHours:1.5,delayHours:0.5,absenceDays:1});
    const overrides={overtimeHours:0,delayHours:0,absenceDays:0};
    expect(await service.calculatePayrollSlip({...input,...overrides})).toMatchObject(overrides);
  });

  it('blocks finalization for drafts and locks confirmed periods',async()=>{
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([{status:'DRAFT'}]);
    await expect(service.finalizePayrollPeriod('period-1')).rejects.toThrow();
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([{status:'CONFIRMED',employeeId:'emp-1'}]);
    await service.finalizePayrollPeriod('period-1');
    expect(mockPrisma.payrollPeriod.update).toHaveBeenCalledWith({where:{id:'period-1'},data:{status:'FINALIZED'}});
  });

  it('keeps a period open when a covered employee lacks a slip', async () => {
    const employees = Array.from({length: 30}, (_, i) => ({
      ...mockEmployee, id: 'employee-' + i, personnelCode: 'EMP-' + (i + 1),
    }));
    mockPrisma.employee.findMany.mockResolvedValueOnce(employees);
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce(
      employees.slice(0, 28).map(e => ({status:'CONFIRMED', employeeId:e.id})),
    );
    await expect(service.finalizePayrollPeriod('period-1')).rejects.toThrow('EMP-29، EMP-30');
    expect(mockPrisma.payrollPeriod.update).not.toHaveBeenCalled();
  });

  it('does not close a period with excess deductions hidden by the zero floor', async () => {
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([{status:'CONFIRMED',employeeId:'emp-1',totalGrossSalary:50,totalDeductions:51}]);
    await expect(service.finalizePayrollPeriod('period-1')).rejects.toThrow('کسورات');
  });

  it('rejects a Paya download while pay can still change', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({...mockPeriod,status:'CALCULATED',slips:[]});
    await expect(service.generatePayaPaymentFile('period-1')).rejects.toThrow('نهایی');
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

  it('مساعده: مسیر قدیمی createSalaryAdvance برای هر دو نقش عادی و hr:manage بازنشسته (410 Gone) شده و رکوردی نمی‌سازد (06.05-F03)', async () => {
    await expect(
      service.createSalaryAdvance(
        {
          employeeId: 'emp-other',
          amount: 1000,
          periodYear: 1405,
          periodMonth: 8,
        },
        staffActor,
      ),
    ).rejects.toBeInstanceOf(GoneException);

    await expect(
      service.createSalaryAdvance(
        { employeeId: 'emp-1', amount: 1000, periodYear: 1405, periodMonth: 8 },
        hrManagerActor,
      ),
    ).rejects.toBeInstanceOf(GoneException);

    expect(mockPrisma.salaryAdvance.create).not.toHaveBeenCalled();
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

  it('تنها مساعده‌های PAID (پرداخت‌شده) از حقوق کسر می‌شوند و APPROVED پرداخت‌نشده کسر نمی‌شود (#5)', async () => {
    mockPrisma.salaryAdvance.findMany.mockResolvedValueOnce([
      { id: 'adv-paid-1', amount: 5000000, status: 'PAID' },
    ]);

    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
    });

    expect(mockPrisma.salaryAdvance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ status: 'PAID' }],
        }),
      }),
    );
    expect(slip.loanDeductions).toBe(5000000);
  });

  it('ویرایش یا تغییر وضعیت فیش پرداخت‌شده (PAID) رد می‌شود (#85)', async () => {
    mockPrisma.payrollSlip.findUnique.mockResolvedValueOnce({
      id: 'slip-paid',
      status: 'PAID',
      periodId: 'period-1',
      employeeId: 'emp-1',
      period: mockPeriod,
      employee: mockEmployee,
    });

    await expect(
      service.updatePayrollSlip('slip-paid', { status: 'CONFIRMED' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('ماندهٔ مرخصی، مرخصی متقاطع با سال جدید را به بازهٔ همان سال برش می‌دهد (#91)', async () => {
    // سال ۱۴۰۴ از 2025-03-21 تا 2026-03-21 است. مرخصی از 2026-03-19 تا 2026-03-23 (۵ روز)
    // ۲ روز در ۱۴۰۴ (۱۹ و ۲۰ مارس) و ۳ روز در ۱۴۰۵ (۲۱ و ۲۲ و ۲۳ مارس)
    mockPrisma.employeeLeave.findMany.mockResolvedValueOnce([
      {
        id: 'l-cross',
        leaveType: 'DAILY',
        startDate: new Date('2026-03-19T00:00:00.000Z'),
        endDate: new Date('2026-03-23T00:00:00.000Z'),
        days: 5,
        hours: 0,
      },
    ]);

    const bal1404 = await service.getLeaveBalance(
      'emp-1',
      { userId: 'user-hr', role: 'MANAGER', permissions: ['hr:view'] },
      '1404',
    );
    expect(bal1404.usedDays).toBe(2);

    mockPrisma.employeeLeave.findMany.mockResolvedValueOnce([
      {
        id: 'l-cross',
        leaveType: 'DAILY',
        startDate: new Date('2026-03-19T00:00:00.000Z'),
        endDate: new Date('2026-03-23T00:00:00.000Z'),
        days: 5,
        hours: 0,
      },
    ]);
    const bal1405 = await service.getLeaveBalance(
      'emp-1',
      { userId: 'user-hr', role: 'MANAGER', permissions: ['hr:view'] },
      '1405',
    );
    expect(bal1405.usedDays).toBe(3);
  });

  it('ثبت مرخصی با تاریخ پایان قبل از شروع رد می‌شود (#91)', async () => {
    await expect(
      service.createLeave(
        {
          employeeId: 'emp-1',
          leaveType: 'DAILY',
          startDate: '2026-12-10',
          endDate: '2026-12-08',
        },
        hrManagerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockPrisma.employeeLeave.create).not.toHaveBeenCalled();
  });

  it('ساعات کسر کار (delayHours) در محاسبهٔ فیش حقوقی کسر می‌شود (#91)', async () => {
    const baseSlip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      delayHours: 0,
    });
    const delayedSlip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      delayHours: 11,
    });

    const hourlyRate = (3000000 * 30) / 220;
    const expectedDeduction = Math.round(11 * hourlyRate);
    expect(delayedSlip.totalDeductions - baseSlip.totalDeductions).toBe(
      expectedDeduction,
    );
    expect(delayedSlip.netPayable).toBe(
      delayedSlip.totalGrossSalary - delayedSlip.totalDeductions,
    );
  });

  it('مدیریت انواع احکام و قراردادهای سفارشی (HrRulingType CRUD) با محافظت از انواع سیستم', async () => {
    const store: any[] = [];
    (mockPrisma as any).hrRulingType = {
      count: jest.fn(() => Promise.resolve(store.length)),
      createMany: jest.fn(({ data }: any) => {
        store.push(
          ...data.map((d: any, idx: number) => ({
            id: `sys-${idx}`,
            ...d,
          })),
        );
        return Promise.resolve({ count: data.length });
      }),
      findMany: jest.fn(() => Promise.resolve(store)),
      findUnique: jest.fn(({ where }: any) =>
        Promise.resolve(
          store.find((r) =>
            where.id ? r.id === where.id : r.code === where.code,
          ) ?? null,
        ),
      ),
      create: jest.fn(({ data }: any) => {
        const row = { id: `custom-${store.length + 1}`, ...data };
        store.push(row);
        return Promise.resolve(row);
      }),
      update: jest.fn(({ where, data }: any) => {
        const idx = store.findIndex((r) => r.id === where.id);
        store[idx] = { ...store[idx], ...data };
        return Promise.resolve(store[idx]);
      }),
      delete: jest.fn(({ where }: any) => {
        const idx = store.findIndex((r) => r.id === where.id);
        const [removed] = store.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    };

    const seeded = await service.getRulingTypes();
    expect(seeded.length).toBeGreaterThanOrEqual(11);

    const created = await service.createRulingType({
      code: 'project bonus',
      label: 'پاداش پروژه',
      category: 'DECREE',
    });
    expect(created.code).toBe('PROJECT_BONUS');

    // پیش‌فرض سیستم قابل حذف نیست
    await expect(service.deleteRulingType('sys-0')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const deleted = await service.deleteRulingType(created.id);
    expect(deleted.deleted).toBe(true);
  });

  it('ثبت مرخصی با تعداد روز مغایر با بازه تاریخ (کمتر یا بیشتر، مثلاً ۱۰ روز برای بازه ۳۰/۳۱ روزه) رد می‌شود', async () => {
    // ۹/۹/۱۴۰۵ (2026-11-30) تا ۹/۱۰/۱۴۰۵ (2026-12-30) = ۳۱ روز تقویمی
    await expect(
      service.createLeave(
        {
          employeeId: 'emp-1',
          leaveType: 'DAILY',
          startDate: '2026-11-30T00:00:00.000Z',
          endDate: '2026-12-30T00:00:00.000Z',
          days: 10,
        },
        hrManagerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockPrisma.employeeLeave.create).not.toHaveBeenCalled();

    // بدون ارسال دستی days، خودِ سرور ۳۱ روز را محاسبه و ثبت می‌کند
    const autoCreated = await service.createLeave(
      {
        employeeId: 'emp-1',
        leaveType: 'DAILY',
        startDate: '2026-11-30T00:00:00.000Z',
        endDate: '2026-12-30T00:00:00.000Z',
      },
      hrManagerActor,
    );
    expect(autoCreated.days).toBe(31);
  });

  it('تغییر قوانین حقوق و بیمه (مثلاً تغییر ۲۳٪ کارفرما به ۲۰٪ و ضرایب اضافه‌کار و سهمیه مرخصی) در محاسبات اعمال می‌شود', async () => {
    mockPrisma.payrollSetting.findUnique.mockResolvedValueOnce({
      year: 1403,
      minimumDailyWage: 3000000,
      workerInsuranceRate: 0.05,
      employerInsuranceRate: 0.2,
      insuranceCeilingMultiplier: 0, // بدون سقف
      childAllowanceExemptFromInsurance: true,
      standardWorkingDaysPerMonth: 30,
      monthlyWorkHours: 200,
      dailyWorkHours: 8,
      overtimeMultiplier: 1.5,
      holidayMultiplier: 1.5,
      nightShiftMultiplier: 0.4,
      annualLeaveEntitlementDays: 26,
      taxExemptionMonthly: 999999999,
      taxBrackets: [{ upTo: null, rate: 0.1 }],
    });

    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      overtimeHours: 10,
    });

    // مزد ساعتی با ۲۰۰ ساعت موظفی: ۹۰,۰۰۰,۰۰۰ / ۲۰۰ = ۴۵۰,۰۰۰؛ اضافه‌کاری ۱۰ ساعت × ۱.۵ = ۶,۷۵۰,۰۰۰
    expect(slip.overtimePay).toBe(6750000);
    // مشمول بیمه (بدون حق اولاد): ۹۰م + ۹م + ۱۴م + ۵م + ۶.۷۵م + ۱۰م = ۱۳۴,۷۵۰,۰۰۰
    expect(slip.workerInsurance).toBe(Math.round(134750000 * 0.05));
    expect(slip.employerInsurance).toBe(Math.round(134750000 * 0.2));

    // سهمیه مرخصی سفارشی ۲۶ روز
    mockPrisma.payrollSetting.findUnique.mockResolvedValueOnce({
      year: 1405,
      minimumDailyWage: 3850000,
      annualLeaveEntitlementDays: 26,
      dailyWorkHours: 8,
      taxExemptionMonthly: 180000000,
      taxBrackets: [{ upTo: null, rate: 0.1 }],
    });
    const bal = await service.getLeaveBalance('emp-1', hrManagerActor, 1405);
    expect(bal.totalEntitledDays).toBe(26);
  });

  // ───────────────────────── تست‌های جامع فاز ۱ منابع انسانی ─────────────────────────

  it('خاتمه خدمت پرسنل بدون حکم و فیش هرگز پرونده و مدارک را حذف فیزیکی نمی‌کند (#2)', async () => {
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-no-contracts',
      terminationDate: null,
    });

    const res = await service.deleteEmployee('emp-no-contracts');

    expect(mockPrisma.$transaction).toHaveBeenCalled();
    expect(mockPrisma.employeeContract.updateMany).toHaveBeenCalledWith({
      where: { employeeId: 'emp-no-contracts', isActive: true },
      data: { isActive: false },
    });
    expect(mockPrisma.employee.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'emp-no-contracts' },
        data: expect.objectContaining({
          isActive: false,
          terminationDate: expect.any(Date),
        }),
      }),
    );
    expect(res.isActive).toBe(false);
  });

  it('محاسبه دسته‌جمعی فیش‌های ویرایش‌شده دستی و دارای اضافه‌کاری را بازنویسی نمی‌کند (#3) و روزهای تنظیمات را می‌خواند (#12)', async () => {
    mockPrisma.payrollSetting.findUnique.mockResolvedValueOnce({
      year: 1403,
      minimumDailyWage: 2388728,
      standardWorkingDaysPerMonth: 28,
      taxExemptionMonthly: 120000000,
      taxBrackets: [{ upTo: null, rate: 0.1 }],
    });
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      { id: 'emp-edited' },
      { id: 'emp-fresh' },
    ]);
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([
      { employeeId: 'emp-edited' },
    ]);

    const result = await service.batchCalculatePayroll('period-1');

    expect(mockPrisma.payrollSlip.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.payrollSlip.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          periodId_employeeId: {
            periodId: 'period-1',
            employeeId: 'emp-fresh',
          },
        },
        create: expect.objectContaining({ workingDays: 28 }),
      }),
    );
    expect(result).toEqual(expect.objectContaining({ count: 1, skipped: 1 }));
  });

  it('فایل پایا فیش‌های PAID و DRAFT را حذف می‌کند و اگر فیش CONFIRMED نباشد خطا می‌دهد (#4)', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      status: "FINALIZED",
      slips: [
        {
          id: 's-paid',
          status: 'PAID',
          netPayable: 50000000,
          employee: { ...mockEmployee, iban: 'IR111111111111111111111111' },
        },
        {
          id: 's-draft',
          status: 'DRAFT',
          netPayable: 40000000,
          employee: { ...mockEmployee, id: 'emp-2', iban: 'IR222222222222222222222222' },
        },
        {
          id: 's-conf',
          status: 'CONFIRMED',
          netPayable: 60000000,
          employee: { ...mockEmployee, id: 'emp-3', personnelCode: 'EMP-3', iban: 'IR220121111111111111111111' },
        },
      ],
    });

    const paya = await service.generatePayaPaymentFile('period-1');
    expect(paya.recordCount).toBe(1);
    expect(paya.totalAmount).toBe(60000000);
    expect(paya.fileName).toContain('export-1');
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action:'HR_PAYA_EXPORT',newData: {totalAmount:60000000,slipIds:['s-conf'],excludedSlipIds:[]} }),
    }));
    expect(paya.skippedPaidCount).toBe(1);
    expect(paya.skippedDraftCount).toBe(1);

    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      status: "FINALIZED",
      slips: [
        {
          id: 's-paid',
          status: 'PAID',
          netPayable: 50000000,
          employee: { ...mockEmployee, iban: 'IR111111111111111111111111' },
        },
      ],
    });
    await expect(service.generatePayaPaymentFile('period-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('تغییر وضعیت مساعده به DEDUCTED یا ویرایش مساعده کسرشده رد می‌شود (#5)', async () => {
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      id: 'adv-1',
      status: 'DEDUCTED',
    });
    await expect(
      service.updateSalaryAdvanceStatus('adv-1', { status: 'PAID' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      id: 'adv-2',
      status: 'APPROVED',
    });
    await expect(
      service.updateSalaryAdvanceStatus('adv-2', { status: 'DEDUCTED' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('محاسبه حقوق ماه گذشته حکم معتبر همان دوره را انتخاب می‌کند نه حکم آینده را (#6)', async () => {
    // دوره آبان ۱۴۰۳: از 2024-10-22 تا 2024-11-21
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1403,
      month: 8,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      contracts: [
        {
          id: 'cnt-future-1405',
          baseDailySalary: 5000000,
          baseMonthlySalary: 150000000,
          housingAllowance: 12000000,
          groceryAllowance: 18000000,
          childAllowancePerChild: 11550000,
          maritalAllowance: 6500000,
          specialAllowance: 0,
          startDate: new Date('2026-03-21T00:00:00.000Z'),
          endDate: null,
          isActive: true,
        },
        {
          id: 'cnt-1403',
          baseDailySalary: 2500000,
          baseMonthlySalary: 75000000,
          housingAllowance: 9000000,
          groceryAllowance: 14000000,
          childAllowancePerChild: 7166184,
          maritalAllowance: 5000000,
          specialAllowance: 0,
          startDate: new Date('2024-03-20T00:00:00.000Z'),
          endDate: new Date('2025-03-20T00:00:00.000Z'),
          isActive: false,
        },
      ],
    });

    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
    });

    expect(slip.contractId).toBe('cnt-1403');
    expect(slip.baseSalaryEarned).toBe(75000000);
  });

  it('صدور فیش برای پرسنل خاتمه‌خدمت‌یافته قبل از دوره یا استخدام‌نشده رد می‌شود (#7)', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1405,
      month: 8,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      isActive: false,
      terminationDate: new Date('2026-05-01T00:00:00.000Z'),
    });

    await expect(
      service.calculatePayrollSlip({ periodId: 'period-1', employeeId: 'emp-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1403,
      month: 1,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      isActive: true,
      hireDate: new Date('2025-01-01T00:00:00.000Z'),
    });

    await expect(
      service.calculatePayrollSlip({ periodId: 'period-1', employeeId: 'emp-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('دیسکت بیمه بدون کد کارگاه یا با کارمند فاقد شماره بیمه رد می‌شود و کارکرد واقعی را درج می‌کند (#8)', async () => {
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      slips: [],
    });
    // بدون کد کارگاه
    await expect(service.generateTaminDiskette('period-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    // کد کارگاه معتبر اما کارمند فاقد شماره بیمه
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      slips: [
        {
          workingDays: 30,
          absenceDays: 2,
          unpaidLeaveDays: 1,
          baseSalaryEarned: 81000000,
          workerInsurance: 5670000,
          employerInsurance: 18630000,
          employee: { ...mockEmployee, insuranceNumber: null },
        },
      ],
    });
    mockPrisma.payrollSetting.findUnique.mockResolvedValueOnce({
      year: 1403,
      minimumDailyWage: 2388728,
      taxExemptionMonthly: 120000000,
      taxBrackets: [{ upTo: null, rate: 0.1 }],
      taminWorkshopCode: '1234567890',
      taminWorkshopName: 'کارگاه کاردو',
    });
    await expect(service.generateTaminDiskette('period-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    // حالت کامل و صحیح
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      slips: [
        {
          workingDays: 30,
          absenceDays: 2,
          unpaidLeaveDays: 1,
          baseSalaryEarned: 81000000,
          workerInsurance: 5670000,
          employerInsurance: 18630000,
          employee: { ...mockEmployee, insuranceNumber: '9876543210' },
        },
      ],
    });
    mockPrisma.payrollSetting.findUnique.mockResolvedValueOnce({
      year: 1403,
      minimumDailyWage: 2388728,
      taxExemptionMonthly: 120000000,
      taxBrackets: [{ upTo: null, rate: 0.1 }],
      taminWorkshopCode: '1234567890',
      taminWorkshopName: 'کارگاه چوب کاردو',
    });
    const disk = await service.generateTaminDiskette('period-1');
    expect(disk.dskkarContent).toContain('1234567890,کارگاه چوب کاردو');
    expect(disk.dskworContent).toContain(',27,3000000,81000000,');
  });

  it('ساعات شب‌کاری، تعطیل‌کاری، حق مأموریت و کسر کار به‌طور مجزا ذخیره می‌شوند (#11)', async () => {
    const slip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      holidayHours: 5,
      nightShiftHours: 10,
      missionAllowance: 2500000,
      delayHours: 4,
    });

    expect(slip.holidayHours).toBe(5);
    expect(slip.nightShiftHours).toBe(10);
    expect(slip.holidayPay).toBeGreaterThan(0);
    expect(slip.nightShiftPay).toBeGreaterThan(0);
    expect(slip.missionAllowance).toBe(2500000);
    expect(slip.delayDeduction).toBeGreaterThan(0);
    expect(slip.bonusAndPerks).toBe(10000000); // فقط specialAllowance؛ بدون تجمیع شب‌کاری/تعطیل‌کاری

    mockPrisma.payrollSlip.findUnique.mockResolvedValueOnce({
      id: 'slip-1',
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      overtimeHours: 0,
      holidayHours: 5,
      nightShiftHours: 10,
      delayHours: 4,
      leaveDays: 0,
      absenceDays: 0,
      loanDeductions: 0,
      otherDeductions: 0,
      missionAllowance: 2500000,
      bonusAndPerks: 10000000,
      status: 'CONFIRMED',
      period: mockPeriod,
      contract: mockEmployee.contracts[0],
      employee: mockEmployee,
    });

    const updated = await service.updatePayrollSlip('slip-1', {
      overtimeHours: 2,
    });
    expect(updated.holidayHours).toBe(5);
    expect(updated.nightShiftHours).toBe(10);
    expect(updated.missionAllowance).toBe(2500000);
    expect(updated.isManuallyEdited).toBe(true);
  });

  it('آمار بار مالی ماهانه حق اولاد را حساب می‌کند و حق تأهل را فقط برای متأهل جمع می‌زند (#13)', async () => {
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      { id: 'e1', isActive: true, insuranceNumber: '111' },
      { id: 'e2', isActive: true, insuranceNumber: '222' },
    ]);
    mockPrisma.employeeContract.findMany = jest.fn().mockResolvedValueOnce([
      {
        baseMonthlySalary: 100000000,
        housingAllowance: 10000000,
        groceryAllowance: 15000000,
        maritalAllowance: 5000000,
        childAllowancePerChild: 10000000,
        seniorityAllowance: 0,
        responsibilityAllowance: 0,
        specialAllowance: 0,
        employee: { maritalStatus: 'MARRIED', childrenCount: 2 },
      },
      {
        baseMonthlySalary: 100000000,
        housingAllowance: 10000000,
        groceryAllowance: 15000000,
        maritalAllowance: 5000000,
        childAllowancePerChild: 10000000,
        seniorityAllowance: 0,
        responsibilityAllowance: 0,
        specialAllowance: 0,
        employee: { maritalStatus: 'SINGLE', childrenCount: 0 },
      },
    ]);
    mockPrisma.department.findMany.mockResolvedValueOnce([]);

    const stats = await service.getHrSummaryStats();
    // نفر اول: ۱۰۰ + ۱۰ + ۱۵ + ۵ (تأهل) + ۲۰ (۲ فرزند) = ۱۵۰م
    // نفر دوم (مجرد): ۱۰۰ + ۱۰ + ۱۵ = ۱۲۵م
    expect(stats.totalMonthlyPayrollCost).toBe(275000000);
  });

  it('ثبت و تأیید مرخصی هم‌پوشان را رد می‌کند (#15)', async () => {
    mockPrisma.employeeLeave.findMany.mockResolvedValueOnce([
      {
        id: 'leave-existing',
        leaveType: 'DAILY',
        hours: 0,
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-03T00:00:00.000Z'),
      },
    ]);

    await expect(
      service.createLeave(
        {
          employeeId: 'emp-1',
          leaveType: 'DAILY',
          startDate: '2026-12-02T00:00:00.000Z',
          endDate: '2026-12-04T00:00:00.000Z',
        },
        hrManagerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    mockPrisma.employeeLeave.findUnique.mockResolvedValueOnce({
      id: 'leave-pending',
      employeeId: 'emp-1',
      leaveType: 'DAILY',
      hours: 0,
      startDate: new Date('2026-12-02T00:00:00.000Z'),
      endDate: new Date('2026-12-04T00:00:00.000Z'),
      status: 'PENDING',
    });
    mockPrisma.employeeLeave.findMany.mockResolvedValueOnce([
      {
        id: 'leave-other',
        leaveType: 'DAILY',
        hours: 0,
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-03T00:00:00.000Z'),
      },
    ]);

    await expect(
      service.updateLeaveStatus('leave-pending', { status: 'APPROVED' }, 'user-hr'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('محاسبه دسته‌ای پرسنل خاتمه‌خدمت‌یافته در دوره را لحاظ می‌کند و شمارشگر skipped را درست گزارش می‌دهد (باگ ۱۹)', async () => {
    // دوره آبان ۱۴۰۳: 2024-10-22 تا 2024-11-21
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1403,
      month: 8,
    });
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      {
        id: 'emp-active',
        isActive: true,
        hireDate: null,
        terminationDate: null,
        contracts: [{ ...mockEmployee.contracts[0], startDate: null, endDate: null }],
      },
      {
        id: 'emp-terminated-mid',
        isActive: false,
        hireDate: null,
        terminationDate: new Date('2024-11-05T00:00:00.000Z'), // روز ۱۵ آبان
        contracts: [{ ...mockEmployee.contracts[0], startDate: null, endDate: null }],
      },
    ]);
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([]);
    mockPrisma.employee.findUnique
      .mockResolvedValueOnce({ ...mockEmployee, id: 'emp-active' })
      .mockResolvedValueOnce({
        ...mockEmployee,
        id: 'emp-terminated-mid',
        isActive: false,
        terminationDate: new Date('2024-11-05T00:00:00.000Z'),
      });

    const res = await service.batchCalculatePayroll('period-1', 30);

    expect(mockPrisma.employee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { isActive: true },
            { isActive: false, terminationDate: { gte: expect.any(Date) } },
          ],
        }),
      }),
    );
    expect(res.count).toBe(2);
    expect(res.skipped).toBe(0);
    // کارگر خاتمه‌خدمت در روز ۱۵ آبان باید متناسب با ۱۵ روز محاسبه شود
    expect(mockPrisma.payrollSlip.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ workingDays: 15 }),
      }),
    );
  });

  it('تغییر حکم وسط ماه (روز ۱ تا ۱۵ ۲۰م، روز ۱۶ تا ۳۰ ۳۰م → ۲۵م) و هم‌خوانی calculate با updatePayrollSlip در ماه‌های ۲۹، ۳۰ و ۳۱ روزه (باگ ۲۰)', async () => {
    // ۱. ماه ۳۰ روزه (آبان ۱۴۰۳: 2024-10-22 تا 2024-11-21؛ روز ۱۶ = 2024-11-06)
    const c1 = {
      id: 'cnt-old',
      baseDailySalary: 0,
      baseMonthlySalary: 20_000_000,
      housingAllowance: 0,
      groceryAllowance: 0,
      childAllowancePerChild: 0,
      maritalAllowance: 0,
      seniorityAllowance: 0,
      responsibilityAllowance: 0,
      specialAllowance: 0,
      startDate: new Date('2024-03-20T00:00:00.000Z'),
      endDate: null,
      createdAt: new Date('2024-03-20T00:00:00.000Z'),
      isActive: false,
    };
    const c2 = {
      id: 'cnt-new',
      baseDailySalary: 0,
      baseMonthlySalary: 30_000_000,
      housingAllowance: 0,
      groceryAllowance: 0,
      childAllowancePerChild: 0,
      maritalAllowance: 0,
      seniorityAllowance: 0,
      responsibilityAllowance: 0,
      specialAllowance: 0,
      startDate: new Date('2024-11-06T00:00:00.000Z'),
      endDate: null,
      createdAt: new Date('2024-11-06T00:00:00.000Z'),
      isActive: true,
    };
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1403,
      month: 8,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      childrenCount: 0,
      maritalStatus: 'SINGLE',
      contracts: [c2, c1],
    });

    const slip30 = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(slip30.workingDays).toBe(30);
    expect(slip30.baseSalaryEarned).toBe(25_000_000);

    // ویرایش دستی همان فیش نیز از همان موتور تسهیم چندقراردادی استفاده می‌کند
    mockPrisma.payrollSlip.findUnique.mockResolvedValueOnce({
      id: 'slip-30',
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      overtimeHours: 0,
      holidayHours: 0,
      nightShiftHours: 0,
      delayHours: 0,
      leaveDays: 0,
      absenceDays: 0,
      loanDeductions: 0,
      otherDeductions: 0,
      missionAllowance: 0,
      status: 'CONFIRMED',
      period: { ...mockPeriod, year: 1403, month: 8 },
      contract: c2,
      employee: {
        ...mockEmployee,
        childrenCount: 0,
        maritalStatus: 'SINGLE',
        contracts: [c2, c1],
      },
    });
    const updated30 = await service.updatePayrollSlip('slip-30', {
      otherDeductions: 100_000,
    });
    expect(updated30.baseSalaryEarned).toBe(25_000_000);

    // ۲. ماه ۲۹ روزه (اسفند ۱۴۰۴: 2026-02-20 تا 2026-03-21) — استخدام از ۱۶ اسفند (2026-03-07 → ۱۴ روز)
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1404,
      month: 12,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      hireDate: new Date('2026-03-07T00:00:00.000Z'),
      contracts: [{ ...c2, startDate: new Date('2026-03-07T00:00:00.000Z') }],
    });
    const slip29 = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(slip29.workingDays).toBe(14);
    expect(slip29.baseSalaryEarned).toBe(14_000_000);

    // ۳. ماه ۳۱ روزه (فروردین ۱۴۰۴: 2025-03-21 تا 2025-04-21) — ترک کار در ۱۰ فروردین (2025-03-30 → ۱۰ روز)
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1404,
      month: 1,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      isActive: false,
      terminationDate: new Date('2025-03-30T00:00:00.000Z'),
      contracts: [{ ...c2, startDate: new Date('2025-01-01T00:00:00.000Z') }],
    });
    const slip31 = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(slip31.workingDays).toBe(10);
    expect(slip31.baseSalaryEarned).toBe(10_000_000);
  });

  it('محاسبه دسته‌ای روزهای سفارشی و وام دستی فیش اولیه را بازنویسی نمی‌کند و کسر هم‌زمان مساعده را مسدود می‌کند (باگ ۲۱)', async () => {
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      {
        id: 'emp-custom-days',
        isActive: true,
        contracts: [{ ...mockEmployee.contracts[0], startDate: null, endDate: null }],
      },
      {
        id: 'emp-manual-loan',
        isActive: true,
        contracts: [{ ...mockEmployee.contracts[0], startDate: null, endDate: null }],
      },
      {
        id: 'emp-auto-adv-only',
        isActive: true,
        contracts: [{ ...mockEmployee.contracts[0], startDate: null, endDate: null }],
      },
    ]);
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([
      {
        id: 's-days',
        employeeId: 'emp-custom-days',
        status: 'CONFIRMED',
        isManuallyEdited: false,
        workingDays: 22,
        loanDeductions: 0,
      },
      {
        id: 's-loan',
        employeeId: 'emp-manual-loan',
        status: 'CONFIRMED',
        isManuallyEdited: false,
        workingDays: 30,
        loanDeductions: 5_000_000,
      },
      {
        id: 's-adv',
        employeeId: 'emp-auto-adv-only',
        status: 'CONFIRMED',
        isManuallyEdited: false,
        workingDays: 30,
        loanDeductions: 2_000_000,
      },
    ]);
    // سابقه مساعده کسرشده: فقط s-adv تمام ۲ میلیونش از مساعده خودکار بوده است
    mockPrisma.salaryAdvance.findMany.mockResolvedValueOnce([
      { payrollSlipId: 's-adv', amount: 2_000_000 },
    ]);
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      id: 'emp-auto-adv-only',
    });

    const batchRes = await service.batchCalculatePayroll('period-1', 30);
    expect(batchRes.count).toBe(1);
    expect(batchRes.skipped).toBe(2);
    expect(mockPrisma.payrollSlip.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.payrollSlip.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          periodId_employeeId: {
            periodId: 'period-1',
            employeeId: 'emp-auto-adv-only',
          },
        },
      }),
    );

    // کسر هم‌زمان مساعده در دو محاسبه موازی: دومی با ConflictException رد می‌شود
    mockPrisma.salaryAdvance.findMany.mockResolvedValueOnce([
      { id: 'adv-race', amount: 1_000_000, status: 'PAID' },
    ]);
    mockPrisma.salaryAdvance.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.calculatePayrollSlip({ periodId: 'period-1', employeeId: 'emp-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('تأیید مساعده در انتظار مشخصات تأییدکننده و زمان را ثبت می‌کند و انتقال غیرمجاز را رد می‌کند (باگ ۲۲)', async () => {
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      id: 'adv-pending',
      status: 'PENDING',
      approvedById: null,
      approvedAt: null,
    });

    await service.updateSalaryAdvanceStatus(
      'adv-pending',
      { status: 'APPROVED' },
      'mgr-user-1',
    );
    expect(mockPrisma.salaryAdvance.update).toHaveBeenCalledWith({
      where: { id: 'adv-pending' },
      data: expect.objectContaining({
        status: 'APPROVED',
        approvedById: 'mgr-user-1',
        approvedAt: expect.any(Date),
      }),
    });

    // مساعده ردشده یا پرداخت‌شده قابل بازگشت نیست
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      id: 'adv-rej',
      status: 'REJECTED',
    });
    await expect(
      service.updateSalaryAdvanceStatus('adv-rej', { status: 'PAID' }, 'mgr-1'),
    ).rejects.toBeInstanceOf(BadRequestException);

    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      id: 'adv-paid',
      status: 'PAID',
    });
    await expect(
      service.updateSalaryAdvanceStatus('adv-paid', { status: 'PENDING' }, 'mgr-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('تغییر وضعیت مساعده APPROVED->PENDING و تاریخ نامعتبر را رد می‌کند و APPROVED/PAID تکراری idempotent است', async () => {
    const existingApproved = {
      id: 'adv-app',
      status: 'APPROVED',
      approvedById: 'orig-mgr',
      approvedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce(existingApproved);
    await expect(
      service.updateSalaryAdvanceStatus('adv-app', { status: 'PENDING' }, 'mgr-2'),
    ).rejects.toBeInstanceOf(BadRequestException);

    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce(existingApproved);
    await expect(
      service.updateSalaryAdvanceStatus('adv-app', { status: 'REJECTED' }, 'mgr-2'),
    ).rejects.toBeInstanceOf(BadRequestException);

    // رکورد متصل به کارتابل (adminRequestId != null) نباید از مسیر قدیمی تغییر کند (06.05-F07)
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      ...existingApproved,
      adminRequestId: 'req-linked-1',
    });
    await expect(
      service.updateSalaryAdvanceStatus('adv-app', { status: 'PAID' }, 'mgr-2'),
    ).rejects.toBeInstanceOf(BadRequestException);

    // تکرار APPROVED نباید approvedById قبلی را بازنویسی کند
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce(existingApproved);
    const sameApp = await service.updateSalaryAdvanceStatus(
      'adv-app',
      { status: 'APPROVED' },
      'mgr-2',
    );
    expect(sameApp.approvedById).toBe('orig-mgr');
    expect(mockPrisma.salaryAdvance.update).not.toHaveBeenCalled();

    // تکرار PAID نباید paidDate تاریخی را بازنویسی کند
    const origPaidDate = new Date('2026-01-10T00:00:00.000Z');
    mockPrisma.salaryAdvance.findUnique.mockResolvedValueOnce({
      id: 'adv-paid-2',
      status: 'PAID',
      paidDate: origPaidDate,
    });
    const samePaid = await service.updateSalaryAdvanceStatus(
      'adv-paid-2',
      { status: 'PAID' },
      'mgr-2',
    );
    expect(samePaid.paidDate).toEqual(origPaidDate);
    expect(mockPrisma.salaryAdvance.update).not.toHaveBeenCalled();

    // تاریخ پرداخت نامعتبر باید ۴۰۰ برگرداند
    await expect(
      service.updateSalaryAdvanceStatus(
        'adv-paid-2',
        { status: 'PAID', paidDate: 'not-a-valid-date' },
        'mgr-2',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('batchCalculatePayroll فیش پرسنل وسط‌ماه با ۳۰ روز سفارشی را محافظت می‌کند و updatePayrollSlip پاداش دستی را حفظ و کسورات کمتر از مساعده کسرشده را رد می‌کند', async () => {
    // دوره آبان ۱۴۰۳: 2024-10-22 تا 2024-11-21 (۳۰ روز) — استخدام در ۱۶ آبان (2024-11-06 → expected=15)
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1403,
      month: 8,
    });
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      {
        id: 'emp-mid-custom30',
        isActive: true,
        hireDate: new Date('2024-11-06T00:00:00.000Z'),
        terminationDate: null,
        contracts: [{ ...mockEmployee.contracts[0], startDate: null, endDate: null }],
      },
    ]);
    // قبلاً دستی یا با حالت قبلی روی 30 روز تنظیم شده است
    mockPrisma.payrollSlip.findMany.mockResolvedValueOnce([
      {
        id: 'slip-mid-30',
        employeeId: 'emp-mid-custom30',
        status: 'CONFIRMED',
        isManuallyEdited: false,
        workingDays: 30,
        unpaidLeaveDays: 0,
        leaveDays: 0,
        bonusAndPerks: 10_000_000,
        loanDeductions: 0,
      },
    ]);

    const batchRes = await service.batchCalculatePayroll('period-1', 30);
    expect(batchRes.skipped).toBe(1);
    expect(batchRes.count).toBe(0);
    expect(mockPrisma.payrollSlip.upsert).not.toHaveBeenCalled();

    await expect(service.updatePayrollSlip('slip-bonus', {status:'PAID'})).rejects.toThrow('مسیر تسویه');
    expect(mockPrisma.payrollSlip.update).not.toHaveBeenCalled();
    // تأیید فیش بدون تغییر پاداش دستی قبلی
    mockPrisma.payrollSlip.findUnique.mockResolvedValueOnce({
      id: 'slip-bonus',
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      overtimeHours: 0,
      holidayHours: 0,
      nightShiftHours: 0,
      delayHours: 0,
      leaveDays: 0,
      absenceDays: 0,
      loanDeductions: 2_000_000,
      otherDeductions: 0,
      missionAllowance: 0,
      bonusAndPerks: 25_000_000, // پاداش دستی بالاتر از ۱۰ میلیون پیش‌فرض حکم
      status: 'CONFIRMED',
      period: mockPeriod,
      contract: mockEmployee.contracts[0],
      employee: mockEmployee,
    });
    mockPrisma.salaryAdvance.findMany.mockResolvedValueOnce([{ amount: 2_000_000 }]);
    const confirmed = await service.updatePayrollSlip('slip-bonus', {
      status: 'CONFIRMED',
    });
    expect(confirmed.bonusAndPerks).toBe(25_000_000);

    // updatePayrollSlip: کاهش loanDeductions به کمتر از مساعده‌های DEDUCTED رد می‌شود
    mockPrisma.payrollSlip.findUnique.mockResolvedValueOnce({
      id: 'slip-bonus',
      periodId: 'period-1',
      employeeId: 'emp-1',
      workingDays: 30,
      overtimeHours: 0,
      holidayHours: 0,
      nightShiftHours: 0,
      delayHours: 0,
      leaveDays: 0,
      absenceDays: 0,
      loanDeductions: 2_000_000,
      otherDeductions: 0,
      missionAllowance: 0,
      bonusAndPerks: 10_000_000,
      status: 'CONFIRMED',
      period: mockPeriod,
      contract: mockEmployee.contracts[0],
      employee: mockEmployee,
    });
    mockPrisma.salaryAdvance.findMany.mockResolvedValueOnce([{ amount: 2_000_000 }]);
    await expect(
      service.updatePayrollSlip('slip-bonus', { loanDeductions: 500_000 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('تبدیل روز با نیمه‌شب تهران (20:30Z) و تسهیم متناسب در ماه ۳۱ روزه و ۲۹ روزه بدون ناپیوستگی کار می‌کند', async () => {
    // ۱. تاریخ غیرنیمه‌شب UTC معادل نیمه‌شب تهران: 2026-03-06T20:30:00Z = 2026-03-07 تهران (۱۶ اسفند، ۱۴ روز مانده)
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1404,
      month: 12,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      hireDate: new Date('2026-03-06T20:30:00.000Z'),
      contracts: [
        {
          ...mockEmployee.contracts[0],
          startDate: new Date('2026-03-06T20:30:00.000Z'),
        },
      ],
    });
    const tehranSlip = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(tehranSlip.workingDays).toBe(14);

    // ۲. ماه ۳۱ روزه (فروردین ۱۴۰۴: 2025-03-21 تا 2025-04-21): استخدام در روز دوم (2025-03-22 → ۳۰/۳۱ → ۲۹ روز معادل استاندارد ۳۰)
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1404,
      month: 1,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      hireDate: new Date('2025-03-22T00:00:00.000Z'),
      contracts: [
        {
          ...mockEmployee.contracts[0],
          startDate: new Date('2025-03-22T00:00:00.000Z'),
        },
      ],
    });
    const slip31Day2 = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(slip31Day2.workingDays).toBe(29);

    // ۳. ماه ۲۹ روزه (اسفند ۱۴۰۴: 2026-02-20 تا 2026-03-21): استخدام از روز دوم (2026-02-21 → ۲۸/۲۹ → ۲۹ روز معادل استاندارد ۳۰)
    mockPrisma.payrollPeriod.findUnique.mockResolvedValueOnce({
      ...mockPeriod,
      year: 1404,
      month: 12,
    });
    mockPrisma.employee.findUnique.mockResolvedValueOnce({
      ...mockEmployee,
      hireDate: new Date('2026-02-21T00:00:00.000Z'),
      contracts: [
        {
          ...mockEmployee.contracts[0],
          startDate: new Date('2026-02-21T00:00:00.000Z'),
        },
      ],
    });
    const slip29Day2 = await service.calculatePayrollSlip({
      periodId: 'period-1',
      employeeId: 'emp-1',
    });
    expect(slip29Day2.workingDays).toBe(29);
  });

  it('06.05-F08 unit: getSalaryAdvances supports pagination with max cap and includes paidBy', async () => {
    (mockPrisma.salaryAdvance as any).count = jest.fn().mockResolvedValue(42);
    mockPrisma.salaryAdvance.findMany.mockResolvedValueOnce([
      { id: 'adv-1', paidBy: { id: 'u-tr', fullName: 'خزانه‌دار' } },
    ]);

    const res: any = await service.getSalaryAdvances(
      { page: 2, limit: 500 },
      { userId: 'mgr-1', role: 'ADMIN' },
    );

    expect(res).toEqual({
      items: [{ id: 'adv-1', paidBy: { id: 'u-tr', fullName: 'خزانه‌دار' } }],
      total: 42,
      page: 2,
      limit: 200,
      totalPages: 1,
    });
    expect(mockPrisma.salaryAdvance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 200,
        take: 200,
        include: expect.objectContaining({
          paidBy: { select: { id: true, fullName: true } },
        }),
      }),
    );
  });
});
