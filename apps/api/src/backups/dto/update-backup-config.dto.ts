import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class UpdateBackupConfigDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  destination?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(59)
  minute?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  keepCount?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  remindAfterHours?: number;

  @IsOptional()
  @IsString()
  mirrorPath?: string;

  @IsOptional()
  @IsBoolean()
  includeStorage?: boolean;
}
