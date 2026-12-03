import {
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsInt,
} from 'class-validator';

export class UpdateLoyaltyTierDto {
  @IsString()
  name: string;

  @IsString()
  color: string;

  @IsNumber()
  minSpend: number;

  @IsNumber()
  minAreaSqM: number;

  @IsNumber()
  discountPercent: number;

  @IsNumber()
  pointsMultiplier: number;

  @IsInt()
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
  pointsPerRial: number;

  @IsInt()
  pointsPerSheet: number;

  @IsNumber()
  pointToRialRate: number;

  @IsNumber()
  maxDiscountPercent: number;

  @IsInt()
  onTimePaymentBonus: number;

  @IsInt()
  referralPoints: number;

  @IsBoolean()
  isClubActive: boolean;
}

export class AdjustCustomerPointsDto {
  @IsInt()
  points: number; // مثبت برای اعطای امتیاز، منفی برای کسر

  @IsString()
  notes: string;
}
