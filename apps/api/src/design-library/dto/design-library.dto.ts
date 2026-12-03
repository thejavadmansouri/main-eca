import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SaveDesignTemplateDto {
  @IsString()
  @MaxLength(64)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  baseCode?: string;

  @IsString()
  @MaxLength(120)
  nameFa!: string;

  @IsString()
  @MaxLength(32)
  family!: string;

  @IsString()
  @MaxLength(32)
  style!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @IsString({ each: true })
  productTypes?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(32)
  @IsString({ each: true })
  tags?: string[];

  @IsObject()
  params!: Record<string, unknown>;

  @IsObject()
  defaults!: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  spec?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  sourceKind?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  sourceLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  license?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  attribution?: string;
}

export class UpdateDesignTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  nameFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  version?: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  defaults?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  spec?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
