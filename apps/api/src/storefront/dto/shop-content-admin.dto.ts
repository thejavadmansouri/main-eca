import { ShopContentKind, ShopContentStatus } from '@prisma/client';
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateShopContentDto {
  @IsOptional()
  @IsEnum(ShopContentKind)
  kind?: ShopContentKind;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(360)
  excerpt?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(50000)
  body!: string;

  @IsOptional()
  @IsEnum(ShopContentStatus)
  status?: ShopContentStatus;
}

export class UpdateShopContentDto {
  @IsOptional()
  @IsEnum(ShopContentKind)
  kind?: ShopContentKind;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(360)
  excerpt?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(50000)
  body?: string;

  @IsOptional()
  @IsEnum(ShopContentStatus)
  status?: ShopContentStatus;
}
