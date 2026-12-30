import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTOهای فاز ۶ منابع انسانی:
 * - خلاصه پرونده و عملکرد کارمند (`EmployeeSummaryQueryDto`)
 * - ثبت حضور و غیاب رسمی (`UpsertAttendanceDto`)
 * - سوابق مثبت، مهارت، آموزش و یادداشت‌های پرونده (`CreateProfileRecordDto`)
 * - پل گردش تأیید مرخصی و مساعده با اتوماسیون اداری (`SubmitLeaveWithWorkflowDto`، `SubmitAdvanceWithWorkflowDto`، `DecideHrWorkflowDto`)
 * - تفکیک پرداخت واقعی مساعده در خزانه/مالی (`MarkAdvancePaidDto`)
 */

export const ATTENDANCE_STATUSES = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'LEAVE',
  'UNPAID_LEAVE',
  'UNAUTHORIZED_ABSENCE',
  'HOLIDAY',
  'OFF',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_SOURCES = ['MANUAL', 'DEVICE', 'LEAVE_SYNC'] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];

export const PROFILE_RECORD_KINDS = [
  'POSITIVE',
  'SKILL',
  'TRAINING',
  'NOTE',
] as const;
export type ProfileRecordKind = (typeof PROFILE_RECORD_KINDS)[number];

export const HR_LEAVE_TYPES = [
  'DAILY',
  'HOURLY',
  'SICK',
  'UNPAID',
  'MARRIAGE',
  'BEREAVEMENT',
  'OTHER',
] as const;
export type HrLeaveType = (typeof HR_LEAVE_TYPES)[number];

export const HR_PAYMENT_METHODS = ['CASH', 'TRANSFER', 'CARD'] as const;
export type HrPaymentMethod = (typeof HR_PAYMENT_METHODS)[number];

export const HR_WORKFLOW_ACTIONS = ['APPROVE', 'REJECT', 'RETURN'] as const;
export type HrWorkflowAction = (typeof HR_WORKFLOW_ACTIONS)[number];

export class EmployeeSummaryQueryDto {
  @IsOptional()
  @IsISO8601({}, { message: 'تاریخ شروع بازه باید فرمت معتبر ISO داشته باشد.' })
  from?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'تاریخ پایان بازه باید فرمت معتبر ISO داشته باشد.' })
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'سال شمسی باید عدد صحیح باشد.' })
  @Min(1300)
  @Max(1500)
  year?: number;
}

export class UpsertAttendanceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  employeeId: string;

  @IsISO8601({}, { message: 'تاریخ کارکرد باید فرمت معتبر ISO داشته باشد.' })
  workDate: string;

  @IsIn(ATTENDANCE_STATUSES, { message: 'وضعیت حضور و غیاب معتبر نیست.' })
  status: AttendanceStatus;

  @IsOptional()
  @IsISO8601({}, { message: 'زمان ورود باید تاریخ/زمان معتبر ISO باشد.' })
  checkInAt?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'زمان خروج باید تاریخ/زمان معتبر ISO باشد.' })
  checkOutAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  workedMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  delayMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  overtimeMinutes?: number;

  @IsOptional()
  @IsIn(ATTENDANCE_SOURCES, { message: 'منبع ثبت حضور و غیاب معتبر نیست.' })
  source?: AttendanceSource;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateProfileRecordDto {
  @IsIn(PROFILE_RECORD_KINDS, {
    message: 'نوع رکورد باید یکی از POSITIVE، SKILL، TRAINING یا NOTE باشد.',
  })
  kind: ProfileRecordKind;

  @IsString()
  @IsNotEmpty({ message: 'عنوان رکورد پرونده الزامی است.' })
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  stationCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  level?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'تاریخ رویداد باید فرمت معتبر ISO داشته باشد.' })
  eventDate?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'تاریخ انقضا باید فرمت معتبر ISO داشته باشد.' })
  expiresAt?: string;

  @IsOptional()
  @IsBoolean()
  isConfidential?: boolean;
}

export class SubmitLeaveWithWorkflowDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  employeeId?: string;

  @IsIn(HR_LEAVE_TYPES, { message: 'نوع مرخصی معتبر نیست.' })
  leaveType: HrLeaveType;

  @IsISO8601({}, { message: 'تاریخ شروع مرخصی باید فرمت معتبر ISO داشته باشد.' })
  startDate: string;

  @IsISO8601({}, { message: 'تاریخ پایان مرخصی باید فرمت معتبر ISO داشته باشد.' })
  endDate: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(24)
  hours?: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  startTime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  endTime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  medicalCertUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class SubmitAdvanceWithWorkflowDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  employeeId?: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'مبلغ مساعده باید عددی باشد.' })
  @Min(1, { message: 'مبلغ مساعده باید بیشتر از صفر باشد.' })
  @Max(1_000_000_000_000)
  amount: number;

  @Type(() => Number)
  @IsInt()
  @Min(1300)
  @Max(1500)
  periodYear: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  periodMonth: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsIn(HR_PAYMENT_METHODS, { message: 'روش پرداخت مساعده معتبر نیست.' })
  paymentMethod?: HrPaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class DecideHrWorkflowDto {
  @IsIn(HR_WORKFLOW_ACTIONS, {
    message: 'اقدام تصمیم باید APPROVE، REJECT یا RETURN باشد.',
  })
  action: HrWorkflowAction;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class MarkAdvancePaidDto {
  @IsOptional()
  @IsString()
  treasuryAccountId?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'تاریخ پرداخت باید فرمت معتبر ISO داشته باشد.' })
  paidDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  trackingCode?: string;

  @IsOptional()
  @IsIn(HR_PAYMENT_METHODS, { message: 'روش پرداخت معتبر نیست.' })
  paymentMethod?: HrPaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  managerNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}
