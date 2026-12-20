import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  IsNumber,
  IsIn,
  IsDateString,
  Min,
  Max,
  IsNotEmpty,
} from 'class-validator';

export const AFTER_SALES_TYPES = [
  'INSTALL_SCHEDULING',
  'POST_INSTALL_SATISFACTION',
  'PERIODIC_CHECKIN',
  'DORMANT_REACTIVATION',
] as const;

export const AFTER_SALES_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'RESCHEDULED',
  'COMPLETED',
  'CANCELLED',
] as const;

export const SITE_READY_STATUSES = [
  'READY',
  'WAITING_SITE',
  'POSTPONED_BY_CUSTOMER',
] as const;

export const REACTIVATION_OUTCOMES = [
  'REACTIVATED',
  'LEAD_CREATED',
  'NO_ANSWER',
  'POSTPONED',
  'DECLINED',
] as const;

export class CreateAfterSalesFollowUpDto {
  @IsString()
  @IsNotEmpty()
  customerId: string;

  @IsIn(AFTER_SALES_TYPES)
  type: (typeof AFTER_SALES_TYPES)[number];

  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsOptional()
  @IsString()
  installationOrderId?: string;

  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @IsOptional()
  @IsString()
  assignedUserId?: string;

  @IsOptional()
  @IsIn(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsString()
  outcomeNotes?: string;
}

export class RecordInstallSchedulingDto {
  @IsOptional()
  @IsDateString()
  preferredInstallDate?: string;

  @IsIn(SITE_READY_STATUSES)
  siteReadyStatus: (typeof SITE_READY_STATUSES)[number];

  @IsOptional()
  @IsString()
  siteReadinessNotes?: string;

  @IsOptional()
  @IsDateString()
  nextFollowUpAt?: string;

  @IsOptional()
  @IsBoolean()
  createInstallationOrder?: boolean;

  @IsOptional()
  @IsString()
  projectAddress?: string;

  @IsOptional()
  @IsString()
  installerLead?: string;

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;
}

export class SubmitSatisfactionDto {
  @IsInt()
  @Min(1)
  @Max(5)
  satisfactionScore: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  qualityScore?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  installerScore?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  timelinessScore?: number;

  @IsOptional()
  @IsBoolean()
  wouldRecommend?: boolean;

  @IsOptional()
  @IsString()
  feedbackComment?: string;

  @IsOptional()
  @IsString()
  dissatisfactionReason?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  schedulePeriodicCheckInDays?: number;
}

export class RecordReactivationOutcomeDto {
  @IsIn(REACTIVATION_OUTCOMES)
  outcome: (typeof REACTIVATION_OUTCOMES)[number];

  @IsOptional()
  @IsString()
  outcomeNotes?: string;

  @IsOptional()
  @IsDateString()
  nextFollowUpAt?: string;

  @IsOptional()
  @IsBoolean()
  grantClubBonus?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  bonusPoints?: number;

  @IsOptional()
  @IsBoolean()
  sendSms?: boolean;

  @IsOptional()
  @IsBoolean()
  createLead?: boolean;

  @IsOptional()
  @IsString()
  leadTitle?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedValue?: number;
}
