import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class JoinCollaborationDto {
  @IsOptional()
  @IsString()
  productionOrderId?: string;

  /** کد سفارش (MO-...) یا بارکد قطعه (1001-1) برای پیوستن سریع با اسکن بارکد در اندروید */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  orderOrPartBarcode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  stationCode: string;

  /** در صورت خالی بودن، خودِ کاربرِ لاگین‌شده به عنوان همکار می‌پیوندد؛ در غیر این صورت همکار انتخابی اضافه می‌شود */
  @IsOptional()
  @IsString()
  helperUserId?: string;

  @IsOptional()
  @IsIn(['LEAD', 'HELPER'])
  role?: 'LEAD' | 'HELPER';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  sharePercent?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CollaboratorShareItemDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  sharePercent: number;
}

export class UpdateCollaborationSharesDto {
  @IsString()
  @IsNotEmpty()
  productionOrderId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  stationCode: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CollaboratorShareItemDto)
  shares: CollaboratorShareItemDto[];
}

export class FinishCollaborationDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ApplyStationTeamCollaborationDto {
  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  orderOrPartBarcode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  stationCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
