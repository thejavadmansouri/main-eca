import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

/** تأیید پین کوتاه اپراتور روی تبلت مشترک کارگاه (DEC-02). */
export class VerifyKioskPinDto {
  @IsUUID()
  employeeId: string;

  @IsString()
  @Matches(/^\d{4,6}$/, {
    message: 'پین اپراتور باید بین ۴ تا ۶ رقم عددی باشد.',
  })
  pin: string;
}

/** تنظیم یا حذف پین تبلت مشترک برای پرونده کارمندی (توسط HR / ADMIN). */
export class SetKioskPinDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,6}$/, {
    message: 'پین اپراتور باید بین ۴ تا ۶ رقم عددی باشد.',
  })
  pin?: string;

  @IsOptional()
  @IsBoolean()
  clear?: boolean;
}
