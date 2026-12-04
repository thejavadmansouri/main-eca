import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { newDate } from 'date-fns-jalali/newDate';
import { getYear } from 'date-fns-jalali/getYear';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { HrDocumentsService } from './hr-documents.service';
import {
  CalculateSlipDto,
  CreateContractDto,
  CreateDepartmentDto,
  CreateEmployeeDto,
  UpdateContractDto,
  UpdateDepartmentDto,
  UpdateEmployeeDto,
  CreateLeaveDto,
  UpdateLeaveStatusDto,
  CreateSalaryAdvanceDto,
  UpdateSalaryAdvanceStatusDto,
  UpdatePayrollSettingDto,
  UpdatePayrollSlipDto,
} from './dto/hr.dto';
import {
  computeIncomeTax,
  defaultRatesFor,
  normalizeTaxBrackets,
  PayrollRates,
} from './payroll-rates';

/** کاربرِ احراز‌شده‌ای که سرویس برای محدودسازی رکوردها لازم دارد. */
export type HrActor = {
  userId?: string;
  role?: string;
  permissions?: string[];
};

@Injectable()
export class HrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hrDocuments: HrDocumentsService,
  ) {}

  // ───────────────────────── محدودهٔ دسترسی (سلف‌سرویس در برابر دید کامل) ─────────────────────────
  /**
   * کسی که `hr:view`/`hr:manage` دارد (یا ADMIN است) کل پرونده‌ها را می‌بیند.
   * بقیه — مثل پرسنل عادی — فقط رکورد خودشان را.
   */
  private hasWideHrAccess(actor?: HrActor): boolean {
    if (!actor) return false;
    if (actor.role === 'ADMIN') return true;
    const perms = Array.isArray(actor.permissions) ? actor.permissions : [];
    return (
      perms.includes('*') ||
      perms.includes('hr:view') ||
      perms.includes('hr:manage')
    );
  }

  /** شناسهٔ پروندهٔ پرسنلیِ متصل به حساب کاربری جاری. */
  private async selfEmployeeId(actor?: HrActor): Promise<string> {
    if (!actor?.userId) throw new ForbiddenException('دسترسی غیرمجاز');
    const employee = await this.prisma.employee.findFirst({
      where: { userId: actor.userId },
      select: { id: true },
    });
    if (!employee) {
      throw new ForbiddenException(
        'حساب کاربری شما به هیچ پروندهٔ پرسنلی متصل نیست؛ برای ثبت درخواست با کارگزینی تماس بگیرید.',
      );
    }
    return employee.id;
  }

  // ───────────────────────── دپارتمان‌ها و ساختار سازمانی ─────────────────────────
  async getDepartments() {
    return this.prisma.department.findMany({
      orderBy: { code: 'asc' },
      include: {
        _count: { select: { employees: true } },
      },
    });
  }

  async createDepartment(dto: CreateDepartmentDto) {
    const existing = await this.prisma.department.findFirst({
      where: { OR: [{ code: dto.code }, { name: dto.name }] },
    });
    if (existing) {
      throw new BadRequestException(
        'واحد سازمانی با این نام یا کد قبلاً تعریف شده است.',
      );
    }
    return this.prisma.department.create({
      data: {
        name: dto.name,
        code: dto.code,
        description: dto.description,
        managerName: dto.managerName,
      },
    });
  }

  async updateDepartment(id: string, dto: UpdateDepartmentDto) {
    const dep = await this.prisma.department.findUnique({ where: { id } });
    if (!dep) throw new NotFoundException('واحد سازمانی یافت نشد.');
    return this.prisma.department.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.code && { code: dto.code }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.managerName !== undefined && { managerName: dto.managerName }),
      },
    });
  }

  // ───────────────────────── پرونده پرسنلی ─────────────────────────
  async getEmployees(
    departmentId?: string,
    search?: string,
    isActive?: boolean,
  ) {
    const where: any = {};
    if (isActive !== undefined) where.isActive = isActive;
    if (departmentId && departmentId !== 'ALL')
      where.departmentId = departmentId;
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { personnelCode: { contains: search, mode: 'insensitive' } },
        { nationalId: { contains: search, mode: 'insensitive' } },
        { mobile: { contains: search, mode: 'insensitive' } },
        { jobTitle: { contains: search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.employee.findMany({
      where,
      include: {
        department: true,
        user: {
          select: {
            id: true,
            username: true,
            role: true,
            isActive: true,
            permissions: true,
          },
        },
        contracts: {
          where: { isActive: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
        _count: { select: { contracts: true, payrollSlips: true } },
      },
      orderBy: { personnelCode: 'asc' },
    });
  }

  availableAccounts() {
    return this.prisma.user.findMany({
      where: { isActive: true, employee: null },
      select: { id: true, username: true, fullName: true },
      orderBy: { username: 'asc' },
    });
  }

  async workshop(id: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!emp) throw new NotFoundException('پرونده پیدا نشد');
    if (!emp.userId) return { stations: [], events: [] };
    const [stations, events] = await Promise.all([
      this.prisma.workstation.findMany({
        where: { assignedUserId: emp.userId, isActive: true },
        select: { id: true, name: true },
      }),
      this.prisma.stationHandoverLog.findMany({
        where: { operatorUserId: emp.userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: {
          id: true,
          createdAt: true,
          fromStationCode: true,
          toStationCode: true,
          status: true,
          defectReason: true,
          defectNotes: true,
          photoUrl: true,
          part: { select: { partName: true } },
          productionOrder: { select: { code: true } },
        },
      }),
    ]);
    return { stations, events };
  }

  async getEmployeeById(id: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { id },
      include: {
        department: true,
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            isActive: true,
            permissions: true,
            workTasksAssigned: {
              take: 10,
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                kind: true,
                status: true,
                priority: true,
                note: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        },
        contracts: { orderBy: { createdAt: 'desc' } },
        payrollSlips: {
          include: { period: true },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!emp) throw new NotFoundException('پرسنل مورد نظر یافت نشد.');
    return emp;
  }

  private async checkAvailableAccount(id: string) {
    const account = await this.prisma.user.findFirst({
      where: { id, isActive: true, employee: null },
      select: { id: true },
    });
    if (!account)
      throw new BadRequestException(
        'حساب انتخابی غیرفعال است یا قبلاً به یک پرونده متصل شده است.',
      );
  }

  private handleEmployeeWriteError(error: unknown): never {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002')
      throw new BadRequestException(
        'حساب ورود، کد ملی یا کد پرسنلی قبلاً ثبت شده است.',
      );
    if (code === 'P2025')
      throw new BadRequestException(
        'پرونده تغییر کرده است. آن را دوباره باز کنید.',
      );
    throw error;
  }

  async createEmployee(dto: CreateEmployeeDto) {
    const dup = await this.prisma.employee.findFirst({
      where: {
        OR: [
          { personnelCode: dto.personnelCode },
          { nationalId: dto.nationalId },
        ],
      },
    });
    if (dup) {
      throw new BadRequestException('کد پرسنلی یا کد ملی تکراری است.');
    }
    if (dto.userId) await this.checkAvailableAccount(dto.userId);
    return this.prisma.employee
      .create({
        data: {
          personnelCode: dto.personnelCode,
          firstName: dto.firstName,
          lastName: dto.lastName,
          nationalId: dto.nationalId,
          birthCertificate: dto.birthCertificate,
          fatherName: dto.fatherName,
          birthDate: dto.birthDate,
          mobile: dto.mobile,
          emergencyPhone: dto.emergencyPhone,
          bloodType: dto.bloodType,
          gender: dto.gender || 'MALE',
          militaryStatus: dto.militaryStatus,
          address: dto.address,
          insuranceNumber: dto.insuranceNumber,
          bankAccount: dto.bankAccount,
          iban: dto.iban,
          maritalStatus: dto.maritalStatus || 'SINGLE',
          childrenCount: dto.childrenCount || 0,
          jobTitle: dto.jobTitle,
          departmentId: dto.departmentId || null,
          userId: dto.userId || null,
          hireDate: dto.hireDate ? new Date(dto.hireDate) : new Date(),
          notes: dto.notes,
        },
        include: { department: true },
      })
      .catch((error) => this.handleEmployeeWriteError(error));
  }

  async updateEmployee(id: string, dto: UpdateEmployeeDto) {
    const emp = await this.prisma.employee.findUnique({ where: { id } });
    if (!emp) throw new NotFoundException('پرسنل مورد نظر یافت نشد.');

    if (dto.nationalId && dto.nationalId !== emp.nationalId) {
      const dup = await this.prisma.employee.findFirst({
        where: { nationalId: dto.nationalId, id: { not: id } },
      });
      if (dup)
        throw new BadRequestException(
          'کد ملی وارد شده متعلق به شخص دیگری است.',
        );
    }

    const linking = !!dto.userId && dto.userId !== emp.userId;
    if (linking) await this.checkAvailableAccount(dto.userId!);
    return this.prisma.employee
      .update({
        where: { id, ...(linking && { AND: [{ userId: emp.userId }] }) },
        data: {
          ...(dto.firstName && { firstName: dto.firstName }),
          ...(dto.lastName && { lastName: dto.lastName }),
          ...(dto.nationalId && { nationalId: dto.nationalId }),
          ...(dto.birthCertificate !== undefined && {
            birthCertificate: dto.birthCertificate,
          }),
          ...(dto.fatherName !== undefined && { fatherName: dto.fatherName }),
          ...(dto.birthDate !== undefined && { birthDate: dto.birthDate }),
          ...(dto.mobile && { mobile: dto.mobile }),
          ...(dto.emergencyPhone !== undefined && {
            emergencyPhone: dto.emergencyPhone,
          }),
          ...(dto.bloodType !== undefined && { bloodType: dto.bloodType }),
          ...(dto.gender !== undefined && { gender: dto.gender }),
          ...(dto.militaryStatus !== undefined && {
            militaryStatus: dto.militaryStatus,
          }),
          ...(dto.address !== undefined && { address: dto.address }),
          ...(dto.insuranceNumber !== undefined && {
            insuranceNumber: dto.insuranceNumber,
          }),
          ...(dto.bankAccount !== undefined && {
            bankAccount: dto.bankAccount,
          }),
          ...(dto.iban !== undefined && { iban: dto.iban }),
          ...(dto.maritalStatus !== undefined && {
            maritalStatus: dto.maritalStatus,
          }),
          ...(dto.childrenCount !== undefined && {
            childrenCount: dto.childrenCount,
          }),
          ...(dto.jobTitle && { jobTitle: dto.jobTitle }),
          ...(dto.departmentId !== undefined && {
            departmentId: dto.departmentId || null,
          }),
          ...(dto.userId !== undefined && { userId: dto.userId || null }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
          ...(dto.hireDate && { hireDate: new Date(dto.hireDate) }),
          ...(dto.terminationDate !== undefined && {
            terminationDate: dto.terminationDate
              ? new Date(dto.terminationDate)
              : null,
          }),
          ...(dto.notes !== undefined && { notes: dto.notes }),
        },
        include: { department: true },
      })
      .catch((error) => this.handleEmployeeWriteError(error));
  }

  async deleteEmployee(id: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { id },
      include: { _count: { select: { contracts: true, payrollSlips: true } } },
    });
    if (!emp) throw new NotFoundException('پرسنل یافت نشد.');

    // در صورتی که فیش یا قرارداد دارد، به صورت نرم غیرفعال شود تا سوابق حسابداری مخدوش نشود
    if (emp._count.contracts > 0 || emp._count.payrollSlips > 0) {
      return this.prisma.employee.update({
        where: { id },
        data: { isActive: false, terminationDate: new Date() },
      });
    }

    return this.hrDocuments.deleteEmployeeWithDocuments(id);
  }

  // ───────────────────────── احکام کارگزینی (Staff Decrees) ─────────────────────────
  async getContracts(employeeId?: string, isActive?: boolean) {
    const where: any = {};
    if (employeeId && employeeId !== 'ALL') where.employeeId = employeeId;
    if (isActive !== undefined) where.isActive = isActive;

    return this.prisma.employeeContract.findMany({
      where,
      include: {
        employee: {
          include: { department: true },
        },
      },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async getContractById(id: string) {
    const contract = await this.prisma.employeeContract.findUnique({
      where: { id },
      include: {
        employee: {
          include: { department: true },
        },
      },
    });
    if (!contract) throw new NotFoundException('حکم کارگزینی یافت نشد.');
    return contract;
  }

  async createContract(dto: CreateContractDto) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
    });
    if (!employee) throw new NotFoundException('پرسنل یافت نشد.');

    // بررسی تکراری نبودن شماره حکم
    const existing = await this.prisma.employeeContract.findUnique({
      where: { contractNumber: dto.contractNumber },
    });
    if (existing) {
      throw new BadRequestException('شماره حکم کارگزینی تکراری است.');
    }

    // غیرفعال کردن احکام قبلی این پرسنل در صورت صدور حکم جدید — همراه با ثبت
    // حکم تازه در یک تراکنش، تا اگر ثبت شکست بخورد حکم فعال قبلی از دست نرود.
    const [, created] = await this.prisma.$transaction([
      this.prisma.employeeContract.updateMany({
        where: { employeeId: dto.employeeId, isActive: true },
        data: { isActive: false },
      }),
      this.prisma.employeeContract.create({
        data: {
          contractNumber: dto.contractNumber,
          employeeId: dto.employeeId,
          contractType: dto.contractType || 'FIXED_TERM',
          decreeType: dto.decreeType || 'INITIAL',
          decreeTitle:
            dto.decreeTitle ||
            `حکم کارگزینی ${employee.firstName} ${employee.lastName}`,
          startDate: new Date(dto.startDate),
          endDate: dto.endDate ? new Date(dto.endDate) : null,
          issueDate: dto.issueDate ? new Date(dto.issueDate) : new Date(),
          baseDailySalary: dto.baseDailySalary,
          baseMonthlySalary: dto.baseMonthlySalary,
          housingAllowance: dto.housingAllowance ?? 9000000,
          groceryAllowance: dto.groceryAllowance ?? 14000000,
          childAllowancePerChild: dto.childAllowancePerChild ?? 7166184,
          maritalAllowance: dto.maritalAllowance ?? 5000000,
          seniorityAllowance: dto.seniorityAllowance ?? 0,
          responsibilityAllowance: dto.responsibilityAllowance ?? 0,
          specialAllowance: dto.specialAllowance ?? 0,
          educationDegree: dto.educationDegree,
          notes: dto.notes,
          isActive: true,
        },
        include: {
          employee: {
            include: { department: true },
          },
        },
      }),
    ]);

    return created;
  }

  async updateContract(id: string, dto: UpdateContractDto) {
    const contract = await this.prisma.employeeContract.findUnique({
      where: { id },
    });
    if (!contract) throw new NotFoundException('حکم کارگزینی یافت نشد.');

    const data = {
      ...(dto.contractType && { contractType: dto.contractType }),
      ...(dto.decreeType && { decreeType: dto.decreeType }),
      ...(dto.decreeTitle && { decreeTitle: dto.decreeTitle }),
      ...(dto.startDate && { startDate: new Date(dto.startDate) }),
      ...(dto.endDate !== undefined && {
        endDate: dto.endDate ? new Date(dto.endDate) : null,
      }),
      ...(dto.issueDate && { issueDate: new Date(dto.issueDate) }),
      ...(dto.baseDailySalary !== undefined && {
        baseDailySalary: dto.baseDailySalary,
      }),
      ...(dto.baseMonthlySalary !== undefined && {
        baseMonthlySalary: dto.baseMonthlySalary,
      }),
      ...(dto.housingAllowance !== undefined && {
        housingAllowance: dto.housingAllowance,
      }),
      ...(dto.groceryAllowance !== undefined && {
        groceryAllowance: dto.groceryAllowance,
      }),
      ...(dto.childAllowancePerChild !== undefined && {
        childAllowancePerChild: dto.childAllowancePerChild,
      }),
      ...(dto.maritalAllowance !== undefined && {
        maritalAllowance: dto.maritalAllowance,
      }),
      ...(dto.seniorityAllowance !== undefined && {
        seniorityAllowance: dto.seniorityAllowance,
      }),
      ...(dto.responsibilityAllowance !== undefined && {
        responsibilityAllowance: dto.responsibilityAllowance,
      }),
      ...(dto.specialAllowance !== undefined && {
        specialAllowance: dto.specialAllowance,
      }),
      ...(dto.educationDegree !== undefined && {
        educationDegree: dto.educationDegree,
      }),
      ...(dto.notes !== undefined && { notes: dto.notes }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    };

    // فعال‌سازی یک حکم، بقیهٔ احکام فعال همان پرسنل را غیرفعال می‌کند تا همیشه
    // دقیقاً یک حکم جاری وجود داشته باشد (محاسبهٔ حقوق فقط یک حکم فعال می‌خواند).
    if (dto.isActive === true) {
      const [, updated] = await this.prisma.$transaction([
        this.prisma.employeeContract.updateMany({
          where: {
            employeeId: contract.employeeId,
            isActive: true,
            id: { not: id },
          },
          data: { isActive: false },
        }),
        this.prisma.employeeContract.update({
          where: { id },
          data,
          include: { employee: { include: { department: true } } },
        }),
      ]);
      return updated;
    }

    return this.prisma.employeeContract.update({
      where: { id },
      data,
      include: {
        employee: { include: { department: true } },
      },
    });
  }

  async deleteContract(id: string) {
    const contract = await this.prisma.employeeContract.findUnique({
      where: { id },
    });
    if (!contract) throw new NotFoundException('حکم کارگزینی یافت نشد.');
    // حذف حکم جاری، محاسبهٔ حقوق پرسنل را می‌شکند؛ اول باید حکم جانشین صادر شود.
    if (contract.isActive) {
      throw new BadRequestException(
        'حکم فعالِ پرسنل قابل حذف نیست؛ ابتدا حکم جدید صادر کنید یا این حکم را غیرفعال کنید.',
      );
    }
    return this.prisma.employeeContract.delete({ where: { id } });
  }

  // ───────────────────────── آمار و شاخص‌های کلیدی منابع انسانی (HR KPIs) ─────────────────────────
  async getHrSummaryStats() {
    const [employees, contracts, departments] = await Promise.all([
      this.prisma.employee.findMany({
        select: {
          id: true,
          isActive: true,
          insuranceNumber: true,
          departmentId: true,
        },
      }),
      this.prisma.employeeContract.findMany({
        where: { isActive: true },
        select: {
          baseMonthlySalary: true,
          housingAllowance: true,
          groceryAllowance: true,
          maritalAllowance: true,
          childAllowancePerChild: true,
          seniorityAllowance: true,
          responsibilityAllowance: true,
          specialAllowance: true,
        },
      }),
      this.prisma.department.findMany({
        select: {
          id: true,
          name: true,
          _count: { select: { employees: true } },
        },
      }),
    ]);

    const totalActiveEmployees = employees.filter((e) => e.isActive).length;
    const totalInactiveEmployees = employees.filter((e) => !e.isActive).length;
    const insuredCount = employees.filter(
      (e) => e.isActive && !!e.insuranceNumber,
    ).length;

    let totalMonthlyPayrollCost = 0;
    contracts.forEach((c) => {
      totalMonthlyPayrollCost +=
        c.baseMonthlySalary +
        c.housingAllowance +
        c.groceryAllowance +
        c.maritalAllowance +
        c.seniorityAllowance +
        c.responsibilityAllowance +
        c.specialAllowance;
    });

    const averageSalary =
      contracts.length > 0
        ? Math.round(totalMonthlyPayrollCost / contracts.length)
        : 0;

    return {
      totalActiveEmployees,
      totalInactiveEmployees,
      totalDepartments: departments.length,
      totalActiveContracts: contracts.length,
      insuredCount,
      totalMonthlyPayrollCost,
      averageSalary,
      departmentBreakdown: departments.map((d) => ({
        id: d.id,
        name: d.name,
        count: d._count.employees,
      })),
    };
  }

  // ───────────────────────── دوره‌های حقوق و دستمزد ─────────────────────────
  async getPayrollPeriods() {
    return this.prisma.payrollPeriod.findMany({
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      include: {
        _count: { select: { slips: true } },
      },
    });
  }

  async createPayrollPeriod(year: number, month: number, title?: string) {
    const existing = await this.prisma.payrollPeriod.findUnique({
      where: { year_month: { year, month } },
    });
    if (existing) {
      throw new BadRequestException(
        `دوره حقوق ماه ${month} سال ${year} قبلاً ایجاد شده است.`,
      );
    }
    const defaultTitle = title || `حقوق و دستمزد ماه ${month} - ${year}`;
    return this.prisma.payrollPeriod.create({
      data: {
        year,
        month,
        title: defaultTitle,
        status: 'DRAFT',
      },
    });
  }

  // ───────────────────────── نرخ‌های قانونی حقوق (به‌تفکیک سال) ─────────────────────────
  /** سال شمسی جاری برای پیش‌فرض‌ها و ماندهٔ مرخصی. */
  currentJalaliYear(): number {
    return getYear(new Date());
  }

  /** نرخ‌های مؤثر یک سال: رکورد ADMIN یا پیش‌فرضِ کد. */
  private async resolvePayrollRates(year: number): Promise<PayrollRates> {
    const setting = await this.prisma.payrollSetting.findUnique({
      where: { year },
    });
    if (!setting) return defaultRatesFor(year);
    return {
      minimumDailyWage: setting.minimumDailyWage,
      taxExemptionMonthly: setting.taxExemptionMonthly,
      taxBrackets: normalizeTaxBrackets(setting.taxBrackets),
    };
  }

  async getPayrollSetting(yearInput?: string | number) {
    const parsed = Number(yearInput);
    const year =
      Number.isInteger(parsed) && parsed > 0
        ? parsed
        : this.currentJalaliYear();

    const setting = await this.prisma.payrollSetting.findUnique({
      where: { year },
    });
    if (!setting) {
      return {
        year,
        ...defaultRatesFor(year),
        isCustom: false,
        taxBrackets: defaultRatesFor(year).taxBrackets,
      };
    }
    return {
      year,
      minimumDailyWage: setting.minimumDailyWage,
      taxExemptionMonthly: setting.taxExemptionMonthly,
      taxBrackets: normalizeTaxBrackets(setting.taxBrackets),
      isCustom: true,
      updatedAt: setting.updatedAt,
    };
  }

  async upsertPayrollSetting(year: number, dto: UpdatePayrollSettingDto) {
    if (!Number.isInteger(year) || year < 1300 || year > 1500) {
      throw new BadRequestException('سال شمسی نامعتبر است.');
    }
    // آخرین پله باید بی‌سقف باشد؛ وگرنه درآمد بالاتر از آن بی‌مالیات می‌ماند.
    const last = dto.taxBrackets[dto.taxBrackets.length - 1];
    if (last.upTo !== null && last.upTo !== undefined) {
      throw new BadRequestException(
        'آخرین پلهٔ مالیات باید بدون سقف (upTo=null) باشد.',
      );
    }
    const taxBrackets = normalizeTaxBrackets(dto.taxBrackets);

    const data = {
      minimumDailyWage: dto.minimumDailyWage,
      taxExemptionMonthly: dto.taxExemptionMonthly,
      taxBrackets: taxBrackets as unknown as Prisma.InputJsonValue,
    };

    return this.prisma.payrollSetting.upsert({
      where: { year },
      create: { year, ...data },
      update: data,
    });
  }

  // ───────────────────────── موتور محاسبه فیش حقوقی مطابق قانون کار ایران ─────────────────────────
  private async approvedLeaveDays(
    employeeId: string,
    year: number,
    month: number,
    leaveType?: string,
  ) {
    // The leave form submits Gregorian calendar dates at midnight UTC.
    const monthStart = (y: number, m: number) => {
      const date = newDate(y, m - 1, 1);
      return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    };
    const start = monthStart(year, month);
    const end =
      month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1);
    const leaves = await this.prisma.employeeLeave.findMany({
      where: {
        employeeId,
        status: 'APPROVED',
        ...(leaveType ? { leaveType } : {}),
        startDate: { lt: new Date(end) },
        endDate: { gte: new Date(start) },
      },
      select: { leaveType: true, startDate: true, endDate: true, hours: true },
    });

    const dayMs = 86400000;
    return leaves.reduce((total, leave) => {
      if (leave.leaveType === 'HOURLY') {
        return (
          total + (leave.startDate.getTime() >= start ? leave.hours / 8 : 0)
        );
      }
      const first = Math.max(
        start,
        Math.floor(leave.startDate.getTime() / dayMs) * dayMs,
      );
      const afterLast = Math.min(
        end,
        (Math.floor(leave.endDate.getTime() / dayMs) + 1) * dayMs,
      );
      return total + (afterLast - first) / dayMs;
    }, 0);
  }

  async calculatePayrollSlip(dto: CalculateSlipDto) {
    const period = await this.prisma.payrollPeriod.findUnique({
      where: { id: dto.periodId },
    });
    if (!period) throw new NotFoundException('دوره حقوق یافت نشد.');

    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      include: {
        contracts: {
          where: { isActive: true },
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!employee) throw new NotFoundException('پرسنل یافت نشد.');

    // فیش پرداخت‌شده نباید با محاسبهٔ دوباره به «تأییدشده» برگردد.
    const existingSlip = await this.prisma.payrollSlip.findUnique({
      where: {
        periodId_employeeId: {
          periodId: dto.periodId,
          employeeId: dto.employeeId,
        },
      },
      select: { status: true },
    });
    if (existingSlip?.status === 'PAID') {
      throw new BadRequestException(
        'فیش حقوقی این پرسنل در این دوره پرداخت شده است و محاسبهٔ مجدد آن مجاز نیست.',
      );
    }

    const contract = employee.contracts[0];
    if (!contract) {
      throw new BadRequestException(
        'برای این پرسنل حکم کارگزینی فعال ثبت نشده است.',
      );
    }

    const workingDays = dto.workingDays ?? 30;
    const overtimeHours = dto.overtimeHours ?? 0;
    const delayHours = dto.delayHours ?? 0;
    const leaveDays =
      dto.leaveDays ??
      (await this.approvedLeaveDays(dto.employeeId, period.year, period.month));
    const absenceDays = dto.absenceDays ?? 0;

    // مرخصی بدون حقوق و غیبت از کارکرد کسر می‌شود (حقوق و مزایای وابسته به کارکرد).
    const unpaidLeaveDays = await this.approvedLeaveDays(
      dto.employeeId,
      period.year,
      period.month,
      'UNPAID',
    );
    const unpaidDays = Math.max(0, unpaidLeaveDays + absenceDays);
    const payableDays = Math.max(0, workingDays - unpaidDays);

    // نرخ‌های قانونی همان سال دوره (حداقل دستمزد، معافیت و پله‌های مالیات).
    const rates = await this.resolvePayrollRates(period.year);

    // بررسی و اعمال خودکار مساعده‌های دریافتی پرسنل در این دوره حقوقی
    const approvedAdvances = await this.prisma.salaryAdvance.findMany({
      where: {
        employeeId: dto.employeeId,
        periodYear: period.year,
        periodMonth: period.month,
        status: { in: ['APPROVED', 'DEDUCTED'] },
      },
    });
    const advanceDeductions = approvedAdvances.reduce(
      (sum, a) => sum + a.amount,
      0,
    );
    const loanDeductions = (dto.loanDeductions ?? 0) + advanceDeductions;
    const otherDeductions = dto.otherDeductions ?? 0;

    // ۱. دستمزد پایه کارکرد ماهانه (روزهای پرداخت‌شده، بدون مرخصی بدون حقوق/غیبت)
    const baseDaily =
      contract.baseDailySalary > 0
        ? contract.baseDailySalary
        : contract.baseMonthlySalary / 30;
    const baseSalaryEarned = Math.round(baseDaily * payableDays);

    // ۲. مزایای مصوب قانون کار به نسبت کارکرد
    const prorateRatio = Math.min(payableDays / 30, 1.0);
    const housingAllowance = Math.round(
      contract.housingAllowance * prorateRatio,
    );
    const groceryAllowance = Math.round(
      contract.groceryAllowance * prorateRatio,
    );

    // ۳. حق اولاد (معاف از بیمه طبق ماده ۸۶ قانون تأمین اجتماعی)
    const childAllowance =
      employee.childrenCount > 0
        ? Math.round(
            contract.childAllowancePerChild *
              employee.childrenCount *
              prorateRatio,
          )
        : 0;

    // ۴. حق عائله‌مندی و تأهل
    const maritalAllowance =
      employee.maritalStatus === 'MARRIED'
        ? Math.round(contract.maritalAllowance * prorateRatio)
        : 0;

    // ۵. پایه سنوات و حق مسئولیت
    const seniorityAllowance = Math.round(
      (contract.seniorityAllowance || 0) * prorateRatio,
    );
    const responsibilityAllowance = Math.round(
      (contract.responsibilityAllowance || 0) * prorateRatio,
    );
    const specialAllowance = Math.round(
      (contract.specialAllowance || 0) * prorateRatio,
    );

    // ۶. اضافه‌کاری، جمعه‌کاری و شب‌کاری قانون کار
    // نرخ ساعتی از دستمزد روزانه ساخته می‌شود تا قراردادهای روزمزد هم نرخ داشته باشند.
    const hourlyBaseRate = (baseDaily * 30) / 220;
    const overtimeHourlyRate = hourlyBaseRate * 1.4;
    const overtimePay = Math.round(overtimeHours * overtimeHourlyRate);
    const holidayHours = dto.holidayHours || 0;
    const holidayPay = Math.round(holidayHours * (hourlyBaseRate * 1.4));
    const nightShiftHours = dto.nightShiftHours || 0;
    const nightShiftPay = Math.round(nightShiftHours * (hourlyBaseRate * 0.35));

    // ۷. پاداش کارگاه و مأموریت
    const bonusAndPerks =
      dto.bonusAndPerks !== undefined
        ? dto.bonusAndPerks
        : specialAllowance +
          seniorityAllowance +
          responsibilityAllowance +
          holidayPay +
          nightShiftPay;

    // ۸. جمع ناخالص حقوق و مزایا
    const totalGrossSalary =
      baseSalaryEarned +
      housingAllowance +
      groceryAllowance +
      childAllowance +
      maritalAllowance +
      overtimePay +
      bonusAndPerks;

    // ۹. پایه مشمول بیمه تأمین اجتماعی (حق اولاد طبق ماده ۸۶ معاف است)
    const rawInsurableEarnings =
      baseSalaryEarned +
      housingAllowance +
      groceryAllowance +
      maritalAllowance +
      overtimePay +
      bonusAndPerks;

    // اعمال سقف ۷ برابر حداقل دستمزد روزانهٔ قانونی (نه دستمزد خودِ فرد)
    const maxMonthlyInsurableWage = rates.minimumDailyWage * 7 * 30;
    const insurableEarnings = Math.min(
      rawInsurableEarnings,
      maxMonthlyInsurableWage,
    );

    // ۱۰. کسورات بیمه: ۷٪ سهم کارگر، ۲۳٪ سهم کارفرما (۲۰٪ عادی + ۳٪ بیکاری)
    const workerInsurance = Math.round(insurableEarnings * 0.07);
    const employerInsurance = Math.round(insurableEarnings * 0.23);

    // ۱۱. مالیات بر درآمد حقوق: معافیت ماهانه + پله‌های تصاعدی همان سال
    const taxableEarnings = Math.max(
      0,
      totalGrossSalary - workerInsurance - rates.taxExemptionMonthly,
    );
    const incomeTax = computeIncomeTax(taxableEarnings, rates.taxBrackets);

    // ۱۲. جمع کسورات و خالص دریافتی
    const totalDeductions =
      workerInsurance + incomeTax + loanDeductions + otherDeductions;
    const netPayable = Math.max(0, totalGrossSalary - totalDeductions);
    const totalEmployerCost = totalGrossSalary + employerInsurance;

    // ثبت یا به‌روزرسانی فیش در دیتابیس
    const slip = await this.prisma.payrollSlip.upsert({
      where: {
        periodId_employeeId: {
          periodId: dto.periodId,
          employeeId: dto.employeeId,
        },
      },
      create: {
        periodId: dto.periodId,
        employeeId: dto.employeeId,
        workingDays,
        overtimeHours,
        delayHours,
        leaveDays,
        absenceDays,
        baseSalaryEarned,
        housingAllowance,
        groceryAllowance,
        childAllowance,
        maritalAllowance,
        overtimePay,
        bonusAndPerks,
        totalGrossSalary,
        workerInsurance,
        employerInsurance,
        incomeTax,
        loanDeductions,
        otherDeductions,
        totalDeductions,
        netPayable,
        totalEmployerCost,
        status: 'CONFIRMED',
      },
      update: {
        workingDays,
        overtimeHours,
        delayHours,
        leaveDays,
        absenceDays,
        baseSalaryEarned,
        housingAllowance,
        groceryAllowance,
        childAllowance,
        maritalAllowance,
        overtimePay,
        bonusAndPerks,
        totalGrossSalary,
        workerInsurance,
        employerInsurance,
        incomeTax,
        loanDeductions,
        otherDeductions,
        totalDeductions,
        netPayable,
        totalEmployerCost,
        status: 'CONFIRMED',
      },
      include: {
        employee: { include: { department: true } },
        period: true,
      },
    });

    // به‌روزرسانی جمع‌های کل دوره
    await this.updatePeriodAggregates(dto.periodId);

    // ثبت وضعیت کسر مساعده‌ها روی فیش
    if (approvedAdvances.length > 0) {
      await this.prisma.salaryAdvance.updateMany({
        where: { id: { in: approvedAdvances.map((a) => a.id) } },
        data: { status: 'DEDUCTED', payrollSlipId: slip.id },
      });
    }

    return slip;
  }

  // ───────────────────────── دریافت جزئیات تکی فیش حقوقی ─────────────────────────
  async getPayrollSlipById(id: string) {
    const slip = await this.prisma.payrollSlip.findUnique({
      where: { id },
      include: {
        employee: {
          include: {
            department: true,
            contracts: {
              where: { isActive: true },
              take: 1,
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        period: true,
        advances: true,
      },
    });
    if (!slip) throw new NotFoundException('فیش حقوقی مورد نظر یافت نشد.');
    return slip;
  }

  // ───────────────────────── ویرایش و تنظیم دستی اقلام فیش حقوقی ─────────────────────────
  async updatePayrollSlip(id: string, dto: UpdatePayrollSlipDto) {
    const existing = await this.prisma.payrollSlip.findUnique({
      where: { id },
      include: {
        period: true,
        employee: {
          include: {
            contracts: {
              where: { isActive: true },
              take: 1,
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });
    if (!existing) throw new NotFoundException('فیش حقوقی مورد نظر یافت نشد.');

    const contract = existing.employee.contracts[0];
    if (!contract) {
      throw new BadRequestException(
        'برای این پرسنل حکم کارگزینی فعال ثبت نشده است.',
      );
    }

    const period = existing.period;
    const employee = existing.employee;

    const workingDays =
      dto.workingDays !== undefined ? dto.workingDays : existing.workingDays;
    const overtimeHours =
      dto.overtimeHours !== undefined
        ? dto.overtimeHours
        : existing.overtimeHours;
    const delayHours =
      dto.delayHours !== undefined ? dto.delayHours : existing.delayHours;
    const leaveDays =
      dto.leaveDays !== undefined ? dto.leaveDays : existing.leaveDays;
    const absenceDays =
      dto.absenceDays !== undefined ? dto.absenceDays : existing.absenceDays;
    const loanDeductions =
      dto.loanDeductions !== undefined
        ? dto.loanDeductions
        : existing.loanDeductions;
    const otherDeductions =
      dto.otherDeductions !== undefined
        ? dto.otherDeductions
        : existing.otherDeductions;

    // مرخصی بدون حقوق تأییدشده + غیبت، از کارکرد کسر می‌شود (هم‌سو با محاسبهٔ خودکار).
    const unpaidLeaveDays = await this.approvedLeaveDays(
      existing.employeeId,
      period.year,
      period.month,
      'UNPAID',
    );
    const unpaidDays = Math.max(0, unpaidLeaveDays + absenceDays);
    const payableDays = Math.max(0, workingDays - unpaidDays);
    const rates = await this.resolvePayrollRates(period.year);

    // ۱. دستمزد پایه کارکرد
    const baseDaily =
      contract.baseDailySalary > 0
        ? contract.baseDailySalary
        : contract.baseMonthlySalary / 30;
    const baseSalaryEarned = Math.round(baseDaily * payableDays);

    // ۲. مزایای قانون کار به نسبت کارکرد
    const prorateRatio = Math.min(payableDays / 30, 1.0);
    const housingAllowance = Math.round(
      contract.housingAllowance * prorateRatio,
    );
    const groceryAllowance = Math.round(
      contract.groceryAllowance * prorateRatio,
    );

    // ۳. حق اولاد (ماده ۸۶ تامین اجتماعی، معاف از بیمه)
    const childAllowance =
      employee.childrenCount > 0
        ? Math.round(
            contract.childAllowancePerChild *
              employee.childrenCount *
              prorateRatio,
          )
        : 0;

    // ۴. حق عائله‌مندی
    const maritalAllowance =
      employee.maritalStatus === 'MARRIED'
        ? Math.round(contract.maritalAllowance * prorateRatio)
        : 0;

    // ۵. پایه سنوات و سایر مزایا
    const seniorityAllowance = Math.round(
      (contract.seniorityAllowance || 0) * prorateRatio,
    );
    const responsibilityAllowance = Math.round(
      (contract.responsibilityAllowance || 0) * prorateRatio,
    );
    const specialAllowance = Math.round(
      (contract.specialAllowance || 0) * prorateRatio,
    );

    // ۶. اضافه‌کاری، تعطیل‌کاری و نوبت‌کاری
    // نرخ ساعتی از دستمزد روزانه تا قرارداد روزمزد هم نرخ داشته باشد.
    const hourlyBaseRate = (baseDaily * 30) / 220;
    const overtimeHourlyRate = hourlyBaseRate * 1.4;
    const overtimePay = Math.round(overtimeHours * overtimeHourlyRate);
    const holidayHours = dto.holidayHours || 0;
    const holidayPay = Math.round(holidayHours * (hourlyBaseRate * 1.4));
    const nightShiftHours = dto.nightShiftHours || 0;
    const nightShiftPay = Math.round(nightShiftHours * (hourlyBaseRate * 0.35));

    // ۷. پاداش و کارانه
    const bonusAndPerks =
      dto.bonusAndPerks !== undefined
        ? dto.bonusAndPerks
        : specialAllowance +
          seniorityAllowance +
          responsibilityAllowance +
          holidayPay +
          nightShiftPay;

    // ۸. جمع ناخالص
    const totalGrossSalary =
      baseSalaryEarned +
      housingAllowance +
      groceryAllowance +
      childAllowance +
      maritalAllowance +
      overtimePay +
      bonusAndPerks;

    // ۹. پایه مشمول بیمه (حق اولاد معاف است)
    const rawInsurableEarnings =
      baseSalaryEarned +
      housingAllowance +
      groceryAllowance +
      maritalAllowance +
      overtimePay +
      bonusAndPerks;

    const maxMonthlyInsurableWage = rates.minimumDailyWage * 7 * 30;
    const insurableEarnings = Math.min(
      rawInsurableEarnings,
      maxMonthlyInsurableWage,
    );

    const workerInsurance = Math.round(insurableEarnings * 0.07);
    const employerInsurance = Math.round(insurableEarnings * 0.23);

    // ۱۰. مالیات: معافیت ماهانه + پله‌های تصاعدی همان سال
    const taxableEarnings = Math.max(
      0,
      totalGrossSalary - workerInsurance - rates.taxExemptionMonthly,
    );
    const incomeTax = computeIncomeTax(taxableEarnings, rates.taxBrackets);

    // ۱۱. جمع کسورات و خالص دریافتی
    const totalDeductions =
      workerInsurance + incomeTax + loanDeductions + otherDeductions;
    const netPayable = Math.max(0, totalGrossSalary - totalDeductions);
    const totalEmployerCost = totalGrossSalary + employerInsurance;

    const updatedSlip = await this.prisma.payrollSlip.update({
      where: { id },
      data: {
        workingDays,
        overtimeHours,
        delayHours,
        leaveDays,
        absenceDays,
        baseSalaryEarned,
        housingAllowance,
        groceryAllowance,
        childAllowance,
        maritalAllowance,
        overtimePay,
        bonusAndPerks,
        totalGrossSalary,
        workerInsurance,
        employerInsurance,
        incomeTax,
        loanDeductions,
        otherDeductions,
        totalDeductions,
        netPayable,
        totalEmployerCost,
        status: dto.status || existing.status,
        ...(dto.paymentReference !== undefined && {
          paymentReference: dto.paymentReference,
        }),
      },
      include: {
        employee: { include: { department: true } },
        period: true,
      },
    });

    await this.updatePeriodAggregates(existing.periodId);
    return updatedSlip;
  }

  // ───────────────────────── محاسبه دسته‌ای کلیه پرسنل در یک دوره ─────────────────────────
  async batchCalculatePayroll(periodId: string, defaultWorkingDays = 30) {
    const activeEmployees = await this.prisma.employee.findMany({
      where: {
        isActive: true,
        contracts: { some: { isActive: true } },
      },
      select: { id: true },
    });

    // فیش‌های پرداخت‌شده در محاسبهٔ دسته‌ای دست نمی‌خورند و وضعیتشان حفظ می‌شود.
    const paidSlips = await this.prisma.payrollSlip.findMany({
      where: { periodId, status: 'PAID' },
      select: { employeeId: true },
    });
    const paidEmployeeIds = new Set(paidSlips.map((s) => s.employeeId));

    const results = [];
    for (const emp of activeEmployees) {
      if (paidEmployeeIds.has(emp.id)) continue;
      const slip = await this.calculatePayrollSlip({
        periodId,
        employeeId: emp.id,
        workingDays: defaultWorkingDays,
      });
      results.push(slip);
    }

    const skipped = paidEmployeeIds.size;
    return {
      message:
        `فیش حقوقی ${results.length} نفر از پرسنل با موفقیت محاسبه و صادر شد.` +
        (skipped > 0 ? ` ${skipped} فیش پرداخت‌شده بدون تغییر باقی ماند.` : ''),
      count: results.length,
      skipped,
    };
  }

  private async updatePeriodAggregates(periodId: string) {
    const slips = await this.prisma.payrollSlip.findMany({
      where: { periodId },
    });
    const totalGrossPay = slips.reduce((sum, s) => sum + s.totalGrossSalary, 0);
    const totalNetPay = slips.reduce((sum, s) => sum + s.netPayable, 0);
    const totalWorkerInsurance = slips.reduce(
      (sum, s) => sum + s.workerInsurance,
      0,
    );
    const totalEmployerInsurance = slips.reduce(
      (sum, s) => sum + s.employerInsurance,
      0,
    );
    const totalIncomeTax = slips.reduce((sum, s) => sum + s.incomeTax, 0);

    await this.prisma.payrollPeriod.update({
      where: { id: periodId },
      data: {
        totalGrossPay,
        totalNetPay,
        totalWorkerInsurance,
        totalEmployerInsurance,
        totalIncomeTax,
        slipsCount: slips.length,
      },
    });
  }

  async getPayrollSlips(periodId: string) {
    return this.prisma.payrollSlip.findMany({
      where: { periodId },
      include: {
        employee: {
          include: {
            department: true,
            // برای پیش‌نمایش ویرایش فیش، دستمزد پایهٔ دقیقِ حکم فعال لازم است.
            contracts: {
              where: { isActive: true },
              take: 1,
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
      orderBy: { employee: { personnelCode: 'asc' } },
    });
  }

  // ───────────────────────── دیسکت بیمه تأمین اجتماعی (DSK) ─────────────────────────
  async generateTaminDiskette(periodId: string) {
    const period = await this.prisma.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        slips: {
          include: {
            employee: true,
          },
          orderBy: { employee: { personnelCode: 'asc' } },
        },
      },
    });
    if (!period) throw new NotFoundException('دوره حقوقی مورد نظر یافت نشد.');

    // بیمه‌شدگان (کسانی که شماره بیمه دارند یا حق بیمه برایشان محاسبه شده)
    const insuredSlips = period.slips.filter(
      (s) => s.workerInsurance > 0 || Boolean(s.employee.insuranceNumber),
    );

    // ۱. ساخت فایل پرسنل (DSKWOR00)
    const dskworRows = [
      'DSK_ID,DSK_NAME,DSK_FATH,DSK_IDNO,DSK_NAT,DSK_NUMB,DSK_WORK,DSK_DWA,DSK_MWA,DSK_WARP,DSK_EAP',
    ];

    for (const slip of insuredSlips) {
      const emp = slip.employee;
      const insNum = emp.insuranceNumber || '0000000000';
      const natId = emp.nationalId || '';
      const dailyWage = Math.round(
        slip.baseSalaryEarned / (slip.workingDays || 30),
      );
      const monthlyWage = Math.round(slip.baseSalaryEarned);
      const workerShare = Math.round(slip.workerInsurance);
      const employerShare = Math.round(slip.employerInsurance);

      dskworRows.push(
        `${insNum},${emp.firstName},${emp.lastName},${emp.fatherName || '-'},${emp.birthCertificate || natId},${natId},${slip.workingDays},${dailyWage},${monthlyWage},${workerShare},${employerShare}`,
      );
    }

    // ۲. ساخت فایل کارگاه (DSKKAR00)
    const totalWage = insuredSlips.reduce(
      (sum, s) => sum + s.baseSalaryEarned,
      0,
    );
    const totalWorkerIns = insuredSlips.reduce(
      (sum, s) => sum + s.workerInsurance,
      0,
    );
    const totalEmployerIns = insuredSlips.reduce(
      (sum, s) => sum + s.employerInsurance,
      0,
    );
    const totalPayment = totalWorkerIns + totalEmployerIns;

    const dskkarContent = [
      'WORKSHOP_CODE,WORKSHOP_NAME,YEAR,MONTH,INSURED_COUNT,TOTAL_WAGE,WORKER_SHARE,EMPLOYER_SHARE,TOTAL_PAYMENT',
      `0000000000,کاردو (سیستم انبارداری و تولید),${period.year},${period.month},${insuredSlips.length},${Math.round(totalWage)},${Math.round(totalWorkerIns)},${Math.round(totalEmployerIns)},${Math.round(totalPayment)}`,
    ].join('\r\n');

    return {
      periodTitle: period.title,
      year: period.year,
      month: period.month,
      insuredCount: insuredSlips.length,
      totalWage,
      totalWorkerIns,
      totalEmployerIns,
      totalPayment,
      dskworFilename: `DSKWOR00_${period.year}_${String(period.month).padStart(2, '0')}.txt`,
      dskworContent: dskworRows.join('\r\n'),
      dskkarFilename: `DSKKAR00_${period.year}_${String(period.month).padStart(2, '0')}.txt`,
      dskkarContent,
    };
  }

  // ───────────────────────── فایل واریز گروهی شبا بانکی (پایا / ساتنا) ─────────────────────────
  async generatePayaPaymentFile(periodId: string) {
    const period = await this.prisma.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        slips: {
          include: {
            employee: true,
          },
          orderBy: { employee: { personnelCode: 'asc' } },
        },
      },
    });
    if (!period) throw new NotFoundException('دوره حقوقی مورد نظر یافت نشد.');

    const payableSlips = period.slips.filter((s) => s.netPayable > 0);
    const withIban = payableSlips.filter((s) => Boolean(s.employee.iban));
    const missingIban = payableSlips.filter((s) => !s.employee.iban);

    // فرمت استاندارد پایا بانکی با امضای یونیکد BOM
    const rows = [
      'ردیف,شماره شبا (IBAN),مبلغ خالص پرداختی (ریال),نام و نام خانوادگی ذینفع,کد پرسنلی,شرح و بابت واریز',
    ];

    let rowIdx = 1;
    for (const slip of withIban) {
      const emp = slip.employee;
      const ibanClean = emp.iban
        ? emp.iban.replace(/\s+/g, '').toUpperCase()
        : '';
      const fullName = `${emp.firstName} ${emp.lastName}`;
      const amount = Math.round(slip.netPayable);
      const desc = `حقوق و دستمزد ${period.title} - ${emp.personnelCode}`;

      rows.push(
        `${rowIdx++},${ibanClean},${amount},"${fullName}",${emp.personnelCode},"${desc}"`,
      );
    }

    const totalAmount = withIban.reduce((sum, s) => sum + s.netPayable, 0);

    return {
      periodTitle: period.title,
      fileName: `PAYA_PAYROLL_${period.year}_${String(period.month).padStart(2, '0')}.csv`,
      csvContent: '\uFEFF' + rows.join('\r\n'),
      recordCount: withIban.length,
      totalAmount,
      missingIbanCount: missingIban.length,
      missingIbanEmployees: missingIban.map((s) => ({
        id: s.employee.id,
        name: `${s.employee.firstName} ${s.employee.lastName}`,
        personnelCode: s.employee.personnelCode,
        netPayable: s.netPayable,
      })),
    };
  }

  // ───────────────────────── مدیریت مرخصی پرسنل ─────────────────────────
  async getLeaves(
    params?: { employeeId?: string; status?: string; leaveType?: string },
    actor?: HrActor,
  ) {
    const where: Prisma.EmployeeLeaveWhereInput = {};
    // کاربر بدون مجوز HR فقط مرخصی‌های خودش را می‌بیند؛ فیلتر employeeId ورودی نادیده گرفته می‌شود.
    const employeeId = this.hasWideHrAccess(actor)
      ? params?.employeeId
      : await this.selfEmployeeId(actor);
    if (employeeId) where.employeeId = employeeId;
    if (params?.status && params.status !== 'ALL') where.status = params.status;
    if (params?.leaveType && params.leaveType !== 'ALL')
      where.leaveType = params.leaveType;

    return this.prisma.employeeLeave.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            personnelCode: true,
            jobTitle: true,
            department: true,
          },
        },
        approvedBy: { select: { id: true, fullName: true, username: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getLeaveBalance(
    employeeId: string,
    actor?: HrActor,
    yearInput?: string | number,
  ) {
    if (!this.hasWideHrAccess(actor)) {
      const own = await this.selfEmployeeId(actor);
      if (employeeId !== own) {
        throw new ForbiddenException('مشاهدهٔ ماندهٔ مرخصی دیگران مجاز نیست.');
      }
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee) throw new NotFoundException('پرسنل یافت نشد.');

    const parsedYear = Number(yearInput);
    const year =
      Number.isInteger(parsedYear) && parsedYear > 0
        ? parsedYear
        : this.currentJalaliYear();

    // سهمیه قانون کار: ۲.۵ روز به ازای هر ماه = ۳۰ روز در سال
    const totalEntitledDays = 30;

    // فقط مرخصی‌های همان سال شمسی؛ سال قبل مانده را مصرف نمی‌کند.
    const yearStart = this.jalaliYearStartUtc(year);
    const yearEnd = this.jalaliYearStartUtc(year + 1);

    const approvedLeaves = await this.prisma.employeeLeave.findMany({
      where: {
        employeeId,
        status: 'APPROVED',
        startDate: { lt: new Date(yearEnd) },
        endDate: { gte: new Date(yearStart) },
      },
    });

    let usedDays = 0;
    let usedHourlyHours = 0;
    let sickDays = 0;
    let unpaidDays = 0;

    for (const l of approvedLeaves) {
      if (l.leaveType === 'DAILY') {
        usedDays += l.days;
      } else if (l.leaveType === 'HOURLY') {
        usedHourlyHours += l.hours;
        usedDays += l.hours / 8; // تبدیل ساعات به روز (هر ۸ ساعت کاری = ۱ روز مرخصی)
      } else if (l.leaveType === 'SICK') {
        sickDays += l.days;
      } else if (l.leaveType === 'UNPAID') {
        unpaidDays += l.days;
      } else {
        usedDays += l.days;
      }
    }

    const remainingDays = Math.max(
      0,
      Math.round((totalEntitledDays - usedDays) * 10) / 10,
    );

    return {
      employeeId,
      year,
      totalEntitledDays,
      usedDays: Math.round(usedDays * 10) / 10,
      usedHourlyHours: Math.round(usedHourlyHours * 10) / 10,
      sickDays,
      unpaidDays,
      remainingDays,
    };
  }

  /** ابتدای سال شمسی به‌صورت UTC (هم‌قالب با تاریخ‌های مرخصی). */
  private jalaliYearStartUtc(year: number): number {
    const date = newDate(year, 0, 1);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  }

  async createLeave(dto: CreateLeaveDto, actor?: HrActor) {
    // سلف‌سرویس: مرخصی همیشه برای پروندهٔ خودِ کاربر ثبت می‌شود.
    const employeeId = this.hasWideHrAccess(actor)
      ? dto.employeeId
      : await this.selfEmployeeId(actor);

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee) throw new NotFoundException('پرسنل یافت نشد.');

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    let days = dto.days || 1;
    let hours = dto.hours || 0;

    if (dto.leaveType === 'HOURLY') {
      if (hours <= 0) hours = 2; // پیش‌فرض ۲ ساعت مرخصی ساعتی
      days = Math.round((hours / 8) * 100) / 100;
    } else {
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      days = Math.max(1, diffDays);
    }

    return this.prisma.employeeLeave.create({
      data: {
        employeeId,
        leaveType: dto.leaveType || 'DAILY',
        startDate: start,
        endDate: end,
        hours,
        days,
        reason: dto.reason || null,
        medicalCertUrl: dto.medicalCertUrl || null,
        status: 'PENDING',
      },
      include: {
        employee: true,
      },
    });
  }

  async updateLeaveStatus(
    id: string,
    dto: UpdateLeaveStatusDto,
    approverUserId?: string,
  ) {
    const leave = await this.prisma.employeeLeave.findUnique({ where: { id } });
    if (!leave) throw new NotFoundException('درخواست مرخصی یافت نشد.');

    return this.prisma.employeeLeave.update({
      where: { id },
      data: {
        status: dto.status,
        managerNotes: dto.managerNotes || null,
        approvedById: approverUserId || null,
        approvedAt: new Date(),
      },
      include: {
        employee: true,
        approvedBy: { select: { fullName: true } },
      },
    });
  }

  async deleteLeave(id: string, actor?: HrActor) {
    const leave = await this.prisma.employeeLeave.findUnique({ where: { id } });
    if (!leave) throw new NotFoundException('درخواست مرخصی یافت نشد.');
    if (!this.hasWideHrAccess(actor)) {
      const own = await this.selfEmployeeId(actor);
      // برای جلوگیری از لو رفتن وجود رکورد دیگران، همان خطای «یافت نشد» برگردانده می‌شود.
      if (leave.employeeId !== own)
        throw new NotFoundException('درخواست مرخصی یافت نشد.');
    }
    if (leave.status === 'APPROVED') {
      throw new BadRequestException('امکان لغو مرخصی تأییدشده وجود ندارد.');
    }
    return this.prisma.employeeLeave.delete({ where: { id } });
  }

  // ───────────────────────── مدیریت مساعده و وام پرسنلی ─────────────────────────
  async getSalaryAdvances(
    params?: {
      employeeId?: string;
      periodYear?: number;
      periodMonth?: number;
      status?: string;
    },
    actor?: HrActor,
  ) {
    const where: Prisma.SalaryAdvanceWhereInput = {};
    const employeeId = this.hasWideHrAccess(actor)
      ? params?.employeeId
      : await this.selfEmployeeId(actor);
    if (employeeId) where.employeeId = employeeId;
    if (params?.periodYear) where.periodYear = Number(params.periodYear);
    if (params?.periodMonth) where.periodMonth = Number(params.periodMonth);
    if (params?.status && params.status !== 'ALL') where.status = params.status;

    return this.prisma.salaryAdvance.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            personnelCode: true,
            jobTitle: true,
            department: true,
          },
        },
        approvedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createSalaryAdvance(dto: CreateSalaryAdvanceDto, actor?: HrActor) {
    const wide = this.hasWideHrAccess(actor);
    // سلف‌سرویس: مساعده برای پروندهٔ خودِ کاربر و در وضعیت «در انتظار بررسی» ثبت می‌شود.
    const employeeId = wide ? dto.employeeId : await this.selfEmployeeId(actor);

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee) throw new NotFoundException('پرسنل یافت نشد.');

    return this.prisma.salaryAdvance.create({
      data: {
        employeeId,
        amount: Number(dto.amount),
        periodYear: Number(dto.periodYear),
        periodMonth: Number(dto.periodMonth),
        reason: dto.reason || null,
        paymentMethod: dto.paymentMethod || 'TRANSFER',
        trackingCode: dto.trackingCode || null,
        status: wide ? 'APPROVED' : 'PENDING',
        approvedById: wide ? (actor?.userId ?? null) : null,
        approvedAt: wide ? new Date() : null,
        paidDate: wide ? new Date() : null,
      },
      include: {
        employee: true,
      },
    });
  }

  async updateSalaryAdvanceStatus(
    id: string,
    dto: UpdateSalaryAdvanceStatusDto,
  ) {
    const adv = await this.prisma.salaryAdvance.findUnique({ where: { id } });
    if (!adv) throw new NotFoundException('رکورد مساعده یافت نشد.');

    return this.prisma.salaryAdvance.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.paidDate && { paidDate: new Date(dto.paidDate) }),
      },
    });
  }
}
