import { IsOptional, IsNumber, IsString } from 'class-validator';

export class CreateDepartmentDto {
  name: string;
  code: string;
  description?: string;
  managerName?: string;
}

export class UpdateDepartmentDto {
  name?: string;
  code?: string;
  description?: string;
  managerName?: string;
}

export class CreateEmployeeDto {
  personnelCode: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  birthCertificate?: string;
  fatherName?: string;
  birthDate?: string;
  mobile: string;
  emergencyPhone?: string;
  bloodType?: string;
  gender?: string;
  militaryStatus?: string;
  address?: string;
  insuranceNumber?: string;
  bankAccount?: string;
  iban?: string;
  maritalStatus?: string;
  childrenCount?: number;
  jobTitle: string;
  departmentId?: string;
  userId?: string;
  hireDate?: string;
  notes?: string;
}

export class UpdateEmployeeDto {
  firstName?: string;
  lastName?: string;
  nationalId?: string;
  birthCertificate?: string;
  fatherName?: string;
  birthDate?: string;
  mobile?: string;
  emergencyPhone?: string;
  bloodType?: string;
  gender?: string;
  militaryStatus?: string;
  address?: string;
  insuranceNumber?: string;
  bankAccount?: string;
  iban?: string;
  maritalStatus?: string;
  childrenCount?: number;
  jobTitle?: string;
  departmentId?: string;
  userId?: string;
  isActive?: boolean;
  hireDate?: string;
  terminationDate?: string;
  notes?: string;
}

export class CreateContractDto {
  contractNumber: string;
  employeeId: string;
  contractType?: string; // FIXED_TERM, PERMANENT, PROBATION, CONTRACTOR
  decreeType?: string; // INITIAL, ANNUAL_INCREASE, PROMOTION, TITLE_CHANGE, TRANSFER, RENEWAL, TERMINATION
  decreeTitle?: string;
  startDate: string;
  endDate?: string;
  issueDate?: string;
  baseDailySalary: number;
  baseMonthlySalary: number;
  housingAllowance?: number;
  groceryAllowance?: number;
  childAllowancePerChild?: number;
  maritalAllowance?: number;
  seniorityAllowance?: number;
  responsibilityAllowance?: number;
  specialAllowance?: number;
  educationDegree?: string;
  notes?: string;
}

export class UpdateContractDto {
  contractType?: string;
  decreeType?: string;
  decreeTitle?: string;
  startDate?: string;
  endDate?: string;
  issueDate?: string;
  baseDailySalary?: number;
  baseMonthlySalary?: number;
  housingAllowance?: number;
  groceryAllowance?: number;
  childAllowancePerChild?: number;
  maritalAllowance?: number;
  seniorityAllowance?: number;
  responsibilityAllowance?: number;
  specialAllowance?: number;
  educationDegree?: string;
  notes?: string;
  isActive?: boolean;
}

export class CalculateSlipDto {
  @IsString()
  periodId: string;

  @IsString()
  employeeId: string;

  @IsOptional()
  @IsNumber()
  workingDays?: number;

  @IsOptional()
  @IsNumber()
  overtimeHours?: number;

  @IsOptional()
  @IsNumber()
  holidayHours?: number;

  @IsOptional()
  @IsNumber()
  nightShiftHours?: number;

  @IsOptional()
  @IsNumber()
  bonusAndPerks?: number;

  @IsOptional()
  @IsNumber()
  missionAllowance?: number;

  @IsOptional()
  @IsNumber()
  delayHours?: number;

  @IsOptional()
  @IsNumber()
  leaveDays?: number;

  @IsOptional()
  @IsNumber()
  absenceDays?: number;

  @IsOptional()
  @IsNumber()
  loanDeductions?: number;

  @IsOptional()
  @IsNumber()
  otherDeductions?: number;
}

export class UpdatePayrollSlipDto {
  @IsOptional()
  @IsNumber()
  workingDays?: number;

  @IsOptional()
  @IsNumber()
  overtimeHours?: number;

  @IsOptional()
  @IsNumber()
  holidayHours?: number;

  @IsOptional()
  @IsNumber()
  nightShiftHours?: number;

  @IsOptional()
  @IsNumber()
  bonusAndPerks?: number;

  @IsOptional()
  @IsNumber()
  missionAllowance?: number;

  @IsOptional()
  @IsNumber()
  delayHours?: number;

  @IsOptional()
  @IsNumber()
  leaveDays?: number;

  @IsOptional()
  @IsNumber()
  absenceDays?: number;

  @IsOptional()
  @IsNumber()
  loanDeductions?: number;

  @IsOptional()
  @IsNumber()
  otherDeductions?: number;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  paymentReference?: string;
}

export class BatchCalculateSlipsDto {
  @IsString()
  periodId: string;

  @IsOptional()
  @IsNumber()
  defaultWorkingDays?: number;
}

export class CreatePayrollPeriodDto {
  @IsNumber()
  year: number;

  @IsNumber()
  month: number;

  @IsOptional()
  @IsString()
  title?: string;
}

export class CreateLeaveDto {
  employeeId: string;
  leaveType: string; // DAILY, HOURLY, SICK, UNPAID, MARRIAGE, BEREAVEMENT, OTHER
  startDate: string;
  endDate: string;
  hours?: number;
  days?: number;
  reason?: string;
  medicalCertUrl?: string;
}

export class UpdateLeaveStatusDto {
  status: string; // APPROVED, REJECTED
  managerNotes?: string;
}

export class CreateSalaryAdvanceDto {
  employeeId: string;
  amount: number;
  periodYear: number;
  periodMonth: number;
  reason?: string;
  paymentMethod?: string; // CASH, TRANSFER
  trackingCode?: string;
}

export class UpdateSalaryAdvanceStatusDto {
  status: string; // APPROVED, DEDUCTED, REJECTED
  paidDate?: string;
}
