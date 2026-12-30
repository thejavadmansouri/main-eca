import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  IsBoolean,
  IsInt,
  IsIn,
  Max,
  Min,
} from 'class-validator';

/** مراحل پایپ‌لاین فروش — تنها مقادیر مجاز برای `stage`. */
export const CRM_STAGES = [
  'LEAD',
  'MEASUREMENT',
  'DESIGN_3D',
  'QUOTATION',
  'NEGOTIATION',
  'WON',
  'LOST',
] as const;

export const CRM_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

export const CRM_SOURCES = [
  'SITE',
  'PHONE',
  'VOICE',
  'REFERRAL',
  'REACTIVATION',
  'SOCIAL',
  'CAMPAIGN',
  'WALK_IN',
  'OTHER',
] as const;

export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

export const TICKET_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_CUSTOMER',
  'RESOLVED',
  'CLOSED',
] as const;

export const TICKET_CATEGORIES = [
  'WARRANTY',
  'INSTALLATION',
  'PRODUCT',
  'BILLING',
  'OTHER',
] as const;

export class CreateCrmLeadDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsString()
  contactName: string;

  @IsString()
  contactPhone: string;

  @IsOptional()
  @IsIn(CRM_STAGES)
  stage?: (typeof CRM_STAGES)[number];

  @IsOptional()
  @IsNumber()
  estimatedValue?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probability?: number;

  @IsOptional()
  @IsString()
  nextFollowUp?: string;

  @IsOptional()
  @IsString()
  assignedUserId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsIn(CRM_SOURCES)
  source?: (typeof CRM_SOURCES)[number];

  @IsOptional()
  @IsIn(CRM_PRIORITIES)
  priority?: (typeof CRM_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  expectedCloseDate?: string;

  @IsOptional()
  @IsString()
  sourceTranscript?: string;
}

/**
 * ویرایش کامل فرصت فروش.
 * همهٔ فیلدها اختیاری‌اند؛ فقط کلیدهای ارسال‌شده تغییر می‌کنند.
 */
export class UpdateCrmLeadDto {
  @IsOptional()
  @IsString()
  title?: string;

  /** رشتهٔ خالی یعنی «قطع اتصال از مشتری». */
  @IsOptional()
  @IsString()
  customerId?: string | null;

  @IsOptional()
  @IsString()
  contactName?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsIn(CRM_STAGES)
  stage?: (typeof CRM_STAGES)[number];

  @IsOptional()
  @IsNumber()
  estimatedValue?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probability?: number;

  /** رشتهٔ خالی یعنی پاک‌کردن تاریخ پیگیری. */
  @IsOptional()
  @IsString()
  nextFollowUp?: string | null;

  @IsOptional()
  @IsString()
  assignedUserId?: string | null;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsIn(CRM_SOURCES)
  source?: (typeof CRM_SOURCES)[number] | null;

  @IsOptional()
  @IsIn(CRM_PRIORITIES)
  priority?: (typeof CRM_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  expectedCloseDate?: string | null;

  @IsOptional()
  @IsString()
  lostReason?: string | null;

  @IsOptional()
  @IsString()
  sourceTranscript?: string | null;
}

export class UpdateLeadStageDto {
  @IsIn(CRM_STAGES)
  stage: (typeof CRM_STAGES)[number];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  operatorName?: string;
}

export class AddLeadActivityDto {
  @IsIn(['CALL', 'MEETING', 'MEASUREMENT_VISIT', 'NOTE', 'STATUS_CHANGE', 'AGENDA_DONE', 'AGENDA_REOPEN'])
  activityType:
    'CALL' | 'MEETING' | 'MEASUREMENT_VISIT' | 'NOTE' | 'STATUS_CHANGE' | 'AGENDA_DONE' | 'AGENDA_REOPEN';

  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  operatorName?: string;
}

export class CreateTicketDto {
  @IsString()
  customerId: string;

  @IsOptional()
  @IsString()
  orderId?: string;

  @IsString()
  subject: string;

  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: (typeof TICKET_PRIORITIES)[number];

  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: (typeof TICKET_CATEGORIES)[number];

  @IsOptional()
  @IsString()
  assignedUserId?: string;

  @IsOptional()
  @IsString()
  initialMessage?: string;
  /// Legacy client name for the same field; accepted for compatibility.
  @IsOptional()
  @IsString()
  message?: string;

  @IsOptional()
  @IsBoolean()
  warrantyCovered?: boolean;

  @IsOptional()
  @IsArray()
  photos?: string[];
}

export class ReplyTicketDto {
  @IsIn(['CLIENT', 'STAFF', 'SYSTEM'])
  senderType: 'CLIENT' | 'STAFF' | 'SYSTEM';

  @IsString()
  senderName: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsArray()
  photos?: string[];

  /** یادداشت داخلی — فقط در CRM دیده می‌شود و به مشتری نمایش داده نمی‌شود. */
  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

export class UpdateTicketStatusDto {
  @IsIn(TICKET_STATUSES)
  status: (typeof TICKET_STATUSES)[number];
}

/** ویرایش مشخصات تیکت بدون تغییر وضعیت. */
export class UpdateTicketDto {
  @IsOptional()
  @IsString()
  subject?: string;

  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: (typeof TICKET_PRIORITIES)[number];

  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: (typeof TICKET_CATEGORIES)[number] | null;

  /** رشتهٔ خالی یعنی «لغو تخصیص». */
  @IsOptional()
  @IsString()
  assignedUserId?: string | null;
}

export class VoiceCrmIntakeDto {
  @IsOptional()
  @IsString()
  transcript?: string;

  @IsOptional()
  autoCreate?: boolean | string;

  @IsOptional()
  @IsString()
  assignedUserId?: string;
}
