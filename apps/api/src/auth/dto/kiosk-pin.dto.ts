import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { normalizeKioskPinDigits } from '../kiosk-operator.util';

/** تأیید پین کوتاه اپراتور روی تبلت مشترک کارگاه (DEC-02). */
export class VerifyKioskPinDto {
  @IsUUID()
  employeeId: string;

  @Transform(({ value }) => normalizeKioskPinDigits(value))
  @IsString()
  @Matches(/^\d{4,6}$/, {
    message: 'پین اپراتور باید بین ۴ تا ۶ رقم عددی باشد.',
  })
  pin: string;
}

/** تنظیم یا حذف پین تبلت مشترک برای پرونده کارمندی (توسط HR / ADMIN). */
export class SetKioskPinDto {
  @IsOptional()
  @Transform(({ value }) => normalizeKioskPinDigits(value))
  @IsString()
  @Matches(/^\d{4,6}$/, {
    message: 'پین اپراتور باید بین ۴ تا ۶ رقم عددی باشد.',
  })
  pin?: string;

  @IsOptional()
  @IsBoolean()
  clear?: boolean;
}
