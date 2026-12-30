import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class CreateAppointmentTypeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  code?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  durationMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  bufferBeforeMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  bufferAfterMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAppointmentTypeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  code?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  durationMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  bufferBeforeMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  bufferAfterMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateAppointmentResourceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsIn(['STAFF', 'ROOM', 'SHOWROOM', 'INSTALLER', 'OTHER'])
  kind: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class UpdateAppointmentResourceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn(['STAFF', 'ROOM', 'SHOWROOM', 'INSTALLER', 'OTHER'])
  kind?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AppointmentGuestInput {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

export class CreateAppointmentDto {
  @IsUUID()
  typeId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  crmLeadId?: string;

  @IsOptional()
  @IsUUID()
  productionOrderId?: string;

  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  privateNote?: string;

  @IsISO8601()
  startTime: string;

  @IsISO8601()
  endTime: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  participantUserIds?: string[];

  @IsOptional()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  participantEmployeeIds?: string[];

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => AppointmentGuestInput)
  guests?: AppointmentGuestInput[];

  @IsOptional()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  resourceIds?: string[];

  /** کانال‌های دعوت هنگام ثبت: SMS، EMAIL یا هر دو. */
  @IsOptional()
  @IsArray()
  @IsEnum(['SMS', 'EMAIL'], { each: true })
  inviteChannels?: string[];

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  /** شرکت‌کننده‌های داخلی به‌شکل آرایه‌ی { userId?, employeeId? } — قرارداد UI. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ParticipantInput)
  participants?: ParticipantInput[];

  @IsOptional()
  @IsIn(['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'NEEDS_ATTENTION'])
  status?: string;

  @IsOptional()
  @IsIn(['INTERNAL', 'PUBLIC', 'GOOGLE'])
  source?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  reminderHoursBefore?: number;

  @IsOptional()
  @IsBoolean()
  sendConfirmation?: boolean;

  @IsOptional()
  @IsBoolean()
  syncCrmFollowUp?: boolean;

  @IsOptional()
  @IsBoolean()
  createCrmLead?: boolean;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(4000)
  sourceTranscript?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsString()
  @MaxLength(300)
  voiceAudioPath?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsString()
  @MaxLength(100)
  voiceAudioMime?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsISO8601()
  voiceAudioExpiresAt?: string | null;
}

export class ParticipantInput {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;
}

export class UpdateAppointmentDto {
  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  customerId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  crmLeadId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  productionOrderId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  responsibleUserId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(2000)
  privateNote?: string | null;

  @IsOptional()
  @IsIn([
    'SCHEDULED',
    'CONFIRMED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'NO_SHOW',
    'NEEDS_ATTENTION',
  ])
  status?: string;

  @IsOptional()
  @IsISO8601()
  startTime?: string;

  @IsOptional()
  @IsISO8601()
  endTime?: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  resourceIds?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ParticipantInput)
  participants?: ParticipantInput[];

  @IsOptional()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  participantUserIds?: string[];

  @IsOptional()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  participantEmployeeIds?: string[];

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => AppointmentGuestInput)
  guests?: AppointmentGuestInput[];

  @IsOptional()
  @IsArray()
  @IsEnum(['SMS', 'EMAIL'], { each: true })
  inviteChannels?: string[];

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsInt()
  @Min(0)
  reminderHoursBefore?: number | null;

  @IsOptional()
  @IsBoolean()
  sendConfirmation?: boolean;

  @IsOptional()
  @IsBoolean()
  syncCrmFollowUp?: boolean;

  /** نسخه‌ی خوش‌بینانه — بدون آن به‌روزرسانی رد می‌شود تا بازنویسی خاموش نشود. */
  @IsInt()
  version: number;
}

export class RescheduleAppointmentDto {
  @IsISO8601()
  startTime: string;

  @IsISO8601()
  endTime: string;

  @IsInt()
  version: number;

  @IsOptional()
  @IsArray()
  @IsEnum(['SMS', 'EMAIL'], { each: true })
  notifyChannels?: string[];

  @IsOptional()
  @IsBoolean()
  syncCrmFollowUp?: boolean;
}

export class CancelAppointmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsInt()
  version: number;
}

export class OutcomeAppointmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  outcome?: string;

  @IsOptional()
  @IsBoolean()
  noShow?: boolean;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsISO8601()
  nextFollowUpAt?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  nextFollowUpOwnerId?: string | null;

  @IsOptional()
  @IsBoolean()
  syncCrmFollowUp?: boolean;

  @IsInt()
  version: number;
}

export class SetGuestResponseDto {
  @IsIn(['PENDING', 'ACCEPTED', 'DECLINED', 'TENTATIVE'])
  response: string;
}

export class CreateReminderConfigDto {
  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsIn(['SMS', 'EMAIL'])
  channel: string;

  @IsOptional()
  @IsString()
  templateKey?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  hoursBefore?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateReminderConfigDto {
  @IsOptional()
  @IsString()
  templateKey?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  hoursBefore?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAppointmentSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  defaultReminderHoursBefore?: number;

  @IsOptional()
  @IsBoolean()
  sameDayOnlyConfirmation?: boolean;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsString()
  workingHoursStart?: string;

  @IsOptional()
  @IsString()
  workingHoursEnd?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  workingDays?: number[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  holidays?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  bookingLeadMinutes?: number;

  @IsOptional()
  @IsBoolean()
  voiceAudioStorageEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  voiceAudioRetentionDays?: number;
}

export class VoiceAppointmentIntakeDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  transcript?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  saveAudio?: boolean;
}

export class CreateBookingLinkDto {
  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @IsUUID()
  resourceId?: string;

  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  @IsOptional()
  @IsUUID()
  guestId?: string;

  @IsIn(['BOOK', 'CONFIRM', 'CANCEL', 'RESCHEDULE'])
  purpose: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}

export class PublicRescheduleDto {
  @IsISO8601()
  startTime: string;

  @IsOptional()
  @IsISO8601()
  endTime?: string;
}

export class PublicBookDto {
  @IsISO8601()
  startTime: string;

  @IsOptional()
  @IsISO8601()
  endTime?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class PublicGuestResponseDto {
  @IsIn(['ACCEPTED', 'DECLINED', 'TENTATIVE'])
  response: string;
}
