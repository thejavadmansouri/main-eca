import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsArray,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaymentMethod } from '@prisma/client';

import { ChequeDto, PaymentDto } from './create-invoice.dto';
import { INT4_MAX } from '../../common/money';

/**
 * دریافت یا پرداخت وجه — از مشتری بابت بدهی، یا دریافت/پرداخت پرسنلی.
 */
export class CreateReceiptDto {
  /** کلید یکتای کلاینت؛ ارسال دوباره رسید تکراری نمی‌سازد. */
  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsIn(['CUSTOMER', 'EMPLOYEE'], {
    message: 'نوع رسید باید CUSTOMER یا EMPLOYEE باشد.',
  })
  receiptKind?: 'CUSTOMER' | 'EMPLOYEE';

  @IsOptional()
  @IsIn(['IN', 'OUT'], {
    message: 'جهت تراکنش باید IN (دریافت) یا OUT (پرداخت) باشد.',
  })
  direction?: 'IN' | 'OUT';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @IsString()
  targetInvoiceId?: string;

  /**
   * سطرهای پرداخت — تسویه‌ی ترکیبی (نقد + کارت + چک) در یک رسید.
   * وقتی فرستاده شود، `amount`/`method`/`cheque`ِ قدیمی نادیده گرفته می‌شود.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentDto)
  payments?: PaymentDto[];

  /** ریال. صفر و منفی بی‌معناست؛ سقف هم برد ستون Int است. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(INT4_MAX)
  amount?: number;

  /** نسیه روشِ دریافت وجه نیست — سرویس هم جداگانه ردش می‌کند. */
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @IsOptional()
  @IsString()
  note?: string;

  /**
   * اجازه‌ی ثبتِ مازاد به‌عنوان پیش‌دریافت. پیش‌فرض خاموش است تا یک صفرِ اضافه
   * بی‌سروصدا مشتری را بستانکار نکند.
   */
  @IsOptional()
  @IsBoolean()
  allowOverpayment?: boolean;

  /** فقط برای شکلِ قدیمیِ تک‌روشه (payments نیامده) — در payments هر سطر چکِ خودش را دارد. */
  @IsOptional()
  @ValidateNested()
  @Type(() => ChequeDto)
  cheque?: ChequeDto;
}
