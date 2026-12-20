import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { FixedAccount } from '@prisma/client';

import { INT4_MAX } from '../../common/money';

export class CreateManualVoucherLineDto {
  @IsEnum(FixedAccount, { message: 'حساب انتخاب‌شده معتبر نیست.' })
  account: FixedAccount;

  @IsOptional()
  @IsInt({ message: 'مبلغ بدهکار باید عدد صحیح ریال باشد.' })
  @Min(0, { message: 'مبلغ بدهکار نمی‌تواند منفی باشد.' })
  @Max(INT4_MAX)
  debit?: number;

  @IsOptional()
  @IsInt({ message: 'مبلغ بستانکار باید عدد صحیح ریال باشد.' })
  @Min(0, { message: 'مبلغ بستانکار نمی‌تواند منفی باشد.' })
  @Max(INT4_MAX)
  credit?: number;

  @IsOptional()
  @IsUUID('4', { message: 'شناسهٔ مشتری معتبر نیست.' })
  customerId?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'شناسهٔ حساب خزانه معتبر نیست.' })
  treasuryAccountId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CreateManualVoucherDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @IsArray({ message: 'سطرهای سند الزامی هستند.' })
  @ArrayMinSize(2, { message: 'سند دستی باید حداقل ۲ سطر داشته باشد.' })
  @ValidateNested({ each: true })
  @Type(() => CreateManualVoucherLineDto)
  lines: CreateManualVoucherLineDto[];
}

export class ReverseManualVoucherDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}
