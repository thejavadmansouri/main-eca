import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  Role,
  ShiftChecklistTargetMode,
  ShiftChecklistTrigger,
} from '@prisma/client';

export class ShiftChecklistItemInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresNote?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class ShiftChecklistAssigneeInputDto {
  @IsOptional()
  @IsString()
  userId?: string | null;

  @IsOptional()
  @IsString()
  employeeId?: string | null;
}

export class CreateShiftChecklistTemplateDto {
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsEnum(ShiftChecklistTrigger)
  trigger?: ShiftChecklistTrigger;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsEnum(ShiftChecklistTargetMode)
  targetMode?: ShiftChecklistTargetMode;

  @IsOptional()
  @IsArray()
  @IsEnum(Role, { each: true })
  targetRoles?: Role[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetStationCodes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetDepartmentIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetJobTitles?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShiftChecklistAssigneeInputDto)
  assignees?: ShiftChecklistAssigneeInputDto[];

  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnMobile?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnStationTablet?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'حداقل یک مورد چک‌لیست لازم است.' })
  @ValidateNested({ each: true })
  @Type(() => ShiftChecklistItemInputDto)
  items!: ShiftChecklistItemInputDto[];
}

export class UpdateShiftChecklistTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsEnum(ShiftChecklistTrigger)
  trigger?: ShiftChecklistTrigger;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsEnum(ShiftChecklistTargetMode)
  targetMode?: ShiftChecklistTargetMode;

  @IsOptional()
  @IsArray()
  @IsEnum(Role, { each: true })
  targetRoles?: Role[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetStationCodes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetDepartmentIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetJobTitles?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShiftChecklistAssigneeInputDto)
  assignees?: ShiftChecklistAssigneeInputDto[];

  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnMobile?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnStationTablet?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShiftChecklistItemInputDto)
  items?: ShiftChecklistItemInputDto[];
}

export class SubmitShiftChecklistItemDto {
  @IsString()
  templateItemId!: string;

  @IsBoolean()
  checked!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class SubmitShiftChecklistDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  workDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  stationCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  deviceType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @IsOptional()
  @IsBoolean()
  finalize?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubmitShiftChecklistItemDto)
  items!: SubmitShiftChecklistItemDto[];
}
