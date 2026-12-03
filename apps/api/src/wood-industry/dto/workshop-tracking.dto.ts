import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class StartWorkSessionDto {
  @IsUUID() requestId: string;

  @IsOptional() @IsString() productionOrderId?: string;

  @IsOptional() @IsString() partId?: string;

  @IsString() @IsNotEmpty() @MaxLength(40) stationCode: string;

  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class IssuePieceLabelDto {
  @IsUUID() requestId: string;

  @IsOptional() @IsInt() @Min(1) @Max(10000) pieceIndex?: number;

  @IsOptional() @IsIn(['ISSUE', 'REPRINT']) action?: 'ISSUE' | 'REPRINT';

  @IsOptional() @IsString() @MaxLength(100) reason?: string;

  @IsOptional() @IsString() @MaxLength(1000) notes?: string;

  @IsOptional() @IsString() @MaxLength(160) printedBy?: string;
}
