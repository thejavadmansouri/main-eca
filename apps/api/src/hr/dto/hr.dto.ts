import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsUUID,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTOهای ماژول منابع انسانی.
 *
 * توجه: پایپ اعتبارسنجی سراسری با `whitelist` و `forbidNonWhitelisted` کار
 * می‌کند؛ پس هر فیلدی که decorator نداشته باشد از بدنه حذف و درخواست با ۴۰۰
 * رد می‌شود. هر فیلد جدید باید اینجا decorator بگیرد.
 */

const GENDERS = ['MALE', 'FEMALE'];
const MARITAL_STATUSES = ['SINGLE', 'MARRIED'];
const CONTRACT_TYPES = ['FIXED_TERM', 'PERMANENT', 'PROBATION', 'CONTRACTOR'];
const DECREE_TYPES = [
  'INITIAL',
  'ANNUAL_INCREASE',
  'PROMOTION',
  'TITLE_CHANGE',
  'TRANSFER',
  'RENEWAL',
  'TERMINATION',
];
const LEAVE_TYPES = [
  'DAILY',
  'HOURLY',
  'SICK',
  'UNPAID',
  'MARRIAGE',
  'BEREAVEMENT',
  'OTHER',
];
const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];
const ADVANCE_STATUSES = [
  'PENDING',
  'APPROVED',
  'PAID',
  'DEDUCTED',
  'REJECTED',
];
const PAYMENT_METHODS = ['CASH', 'TRANSFER', 'CARD'];
const PAYROLL_SLIP_STATUSES = ['DRAFT', 'CONFIRMED', 'PAID'];

export class CreateDepartmentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  managerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  managerUserId?: string | null;
}

export class UpdateDepartmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  managerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  managerUserId?: string | null;
}

export class CreateEmployeeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  personnelCode: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  nationalId: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  birthCertificate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  fatherName?: string;

  /** تاریخ تولد به‌صورت متن (ممکن است شمسی با ارقام فارسی باشد). */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  birthDate?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  mobile: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  emergencyPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  bloodType?: string;

  @IsOptional()
  @IsIn(GENDERS)
  gender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  militaryStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  insuranceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  bankAccount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  iban?: string;

  @IsOptional()
  @IsIn(MARITAL_STATUSES)
  maritalStatus?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  childrenCount?: number;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  jobTitle: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  departmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  supervisorUserId?: string | null;

  /** تاریخ استخدام؛ ISO یا متن تاریخ. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  hireDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  nationalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  birthCertificate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  fatherName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  mobile?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  emergencyPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  bloodType?: string;

  @IsOptional()
  @IsIn(GENDERS)
  gender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  militaryStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  insuranceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  bankAccount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  iban?: string;

  @IsOptional()
  @IsIn(MARITAL_STATUSES)
  maritalStatus?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  childrenCount?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  jobTitle?: string;

  /** `null` یعنی «بدون واحد سازمانی» و با IsOptional پذیرفته می‌شود. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  departmentId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  userId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  supervisorUserId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  hireDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  terminationDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class CreateContractDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  contractNumber: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  employeeId: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  contractType?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  decreeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  decreeTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customDecreeLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customContractLabel?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  startDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  issueDate?: string;

  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  baseDailySalary: number;

  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  baseMonthlySalary: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  housingAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  groceryAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  childAllowancePerChild?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maritalAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  seniorityAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  responsibilityAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  specialAllowance?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  educationDegree?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateContractDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  contractNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  contractType?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  decreeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  decreeTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customDecreeLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customContractLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  startDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  issueDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  baseDailySalary?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  baseMonthlySalary?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  housingAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  groceryAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  childAllowancePerChild?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maritalAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  seniorityAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  responsibilityAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  specialAllowance?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  educationDegree?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CalculateSlipDto {
  @IsString()
  periodId: string;

  @IsString()
  employeeId: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(31)
  workingDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(500)
  overtimeHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(500)
  holidayHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(500)
  nightShiftHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  bonusAndPerks?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  missionAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(744)
  delayHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(31)
  leaveDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(31)
  absenceDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  loanDeductions?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  otherDeductions?: number;
}

export class ReverseSalaryDto {
  @IsUUID()
  voucherId!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class UpdatePayrollSlipDto {
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;

  @IsOptional()
  @IsString()
  treasuryAccountId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(31)
  workingDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(500)
  overtimeHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(500)
  holidayHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(500)
  nightShiftHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  bonusAndPerks?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  missionAllowance?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(744)
  delayHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(31)
  leaveDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(31)
  absenceDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  loanDeductions?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  otherDeductions?: number;

  @IsOptional()
  @IsIn(PAYROLL_SLIP_STATUSES)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;
}

export class BatchCalculateSlipsDto {
  @IsString()
  periodId: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(31)
  defaultWorkingDays?: number;
}

export class CreatePayrollPeriodDto {
  @IsNumber()
  @Min(1300)
  @Max(1500)
  year: number;

  @IsNumber()
  @Min(1)
  @Max(12)
  month: number;

  @IsOptional()
  @IsString()
  title?: string;
}

export class CreateLeaveDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  employeeId: string;

  @IsIn(LEAVE_TYPES)
  leaveType: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  startDate: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  endDate: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  hours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(366)
  days?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  medicalCertUrl?: string;
}

export class UpdateLeaveStatusDto {
  @IsIn(LEAVE_STATUSES)
  status: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  managerNotes?: string;
}

export class CreateSalaryAdvanceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  employeeId: string;

  @IsNumber()
  @Min(1)
  @Max(1_000_000_000_000)
  amount: number;

  @IsNumber()
  @Min(1200)
  @Max(2200)
  periodYear: number;

  @IsNumber()
  @Min(1)
  @Max(12)
  periodMonth: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  trackingCode?: string;
}

export class UpdateSalaryAdvanceStatusDto {
  @IsOptional()
  @IsString()
  treasuryAccountId?: string;

  @IsIn(ADVANCE_STATUSES)
  status: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  paidDate?: string;
}

/** یک پلهٔ مالیات بر درآمد حقوق (ریال). */
export class PayrollTaxBracketDto {
  /** سقف پله؛ برای آخرین پله null/حذف‌شده یعنی بی‌سقف. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  upTo?: number | null;

  /** نرخ این پله بین ۰ و ۱ (مثلاً 0.1 برای ۱۰٪). */
  @IsNumber()
  @Min(0)
  @Max(1)
  rate: number;
}

/** نرخ‌ها، ضرایب و قوانین حقوق و دستمزد یک سال شمسی — قابل ویرایش توسط مدیر کل / ادمین. */
export class UpdatePayrollSettingDto {
  @IsOptional()
  @IsArray()
  @IsString({each:true})
  @MaxLength(100,{each:true})
  shiftDefinitions?: string[];

  @IsNumber()
  @Min(1)
  minimumDailyWage: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  housingAllowanceDefault?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  groceryAllowanceDefault?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  childAllowancePerChildDefault?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  maritalAllowanceDefault?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000_000)
  seniorityAllowanceDefault?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  workerInsuranceRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  employerInsuranceRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  insuranceCeilingMultiplier?: number;

  @IsOptional()
  @IsBoolean()
  childAllowanceExemptFromInsurance?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(31)
  standardWorkingDaysPerMonth?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(744)
  monthlyWorkHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(24)
  dailyWorkHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10)
  overtimeMultiplier?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10)
  holidayMultiplier?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10)
  nightShiftMultiplier?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(366)
  annualLeaveEntitlementDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(90)
  longTermLeaveThresholdDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(12)
  maxHourlyLeaveHoursPerDay?: number;

  @IsNumber()
  @Min(0)
  taxExemptionMonthly: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PayrollTaxBracketDto)
  taxBrackets: PayrollTaxBracketDto[];

  @IsOptional()
  @IsString()
  @MaxLength(20)
  taminWorkshopCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  taminWorkshopName?: string;
}

export class CreateHrRulingTypeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  code: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label: string;

  @IsIn(['DECREE', 'CONTRACT'])
  category: 'DECREE' | 'CONTRACT';

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

export class UpdateHrRulingTypeDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  code?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsIn(['DECREE', 'CONTRACT'])
  category?: 'DECREE' | 'CONTRACT';

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}
