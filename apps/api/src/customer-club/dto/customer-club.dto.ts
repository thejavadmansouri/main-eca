import {
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  Min,
} from 'class-validator';

export class UpdateLoyaltyTierDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  color: string;

  @IsNumber()
  @Min(0)
  minSpend: number;

  @IsNumber()
  @Min(0)
  minAreaSqM: number;

  @IsNumber()
  @Min(0)
  discountPercent: number;

  @IsNumber()
  @Min(0)
  pointsMultiplier: number;

  @IsInt()
  @Min(0)
  sortOrder: number;

  @IsOptional()
  @IsString()
  perks?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateClubSettingsDto {
  @IsString()
  scoringBasis: 'COMBINED' | 'FINANCIAL' | 'VOLUME';

  @IsNumber()
  @Min(0)
  pointsPerRial: number;

  @IsInt()
  @Min(0)
  pointsPerSheet: number;

  @IsNumber()
  @Min(0)
  pointToRialRate: number;

  @IsNumber()
  @Min(0)
  maxDiscountPercent: number;

  @IsInt()
  @Min(0)
  onTimePaymentBonus: number;

  @IsInt()
  @Min(0)
  referralPoints: number;

  @IsBoolean()
  isClubActive: boolean;

  @IsOptional()
  @IsBoolean()
  autoEnrollAfterInstall?: boolean;

  @IsOptional()
  @IsBoolean()
  sendAutoClubSms?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  installCompletionBonus?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  surveyBonusPoints?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  reactivationBonusPoints?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  dormantWarningDaysWholesale?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  dormantCriticalDaysWholesale?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  dormantWarningDaysRetail?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  dormantCriticalDaysRetail?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  postInstallFollowUpDelayHours?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  reactivationCooldownDays?: number;
}

export class AdjustCustomerPointsDto {
  @IsInt()
  points: number; // مثبت برای اعطای امتیاز، منفی برای کسر

  @IsString()
  @IsNotEmpty()
  notes: string;
}

export class EnrollCustomerDto {
  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  awardWelcomePoints?: boolean;
}

export class GrantReactivationBonusDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  points?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  sendSms?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  cooldownDays?: number;
}
