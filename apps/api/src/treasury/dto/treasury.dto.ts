import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/**
 * DTOهای خزانه‌داری.
 *
 * پایپ اعتبارسنجی سراسری با `whitelist + forbidNonWhitelisted` کار می‌کند؛ پس
 * هر فیلد بدون decorator کل درخواست را با ۴۰۰ رد می‌کند. این فایل قبلاً برای
 * چک و انتقال وجه هیچ decorator نداشت و همهٔ آن اکشن‌ها از کار افتاده بودند.
 */

const ACCOUNT_TYPES = ['BANK', 'CASH_DESK', 'PETTY_CASH'];
const CHEQUE_TYPES = ['RECEIVABLE', 'PAYABLE'];
export const SAYAD_STATUSES = [
  'UNREGISTERED',
  'REGISTERED',
  'CONFIRMED',
  'REJECTED',
] as const;
/** سقف منطقی مبلغ (ریال) برای جلوگیری از سرریز و اشتباه تایپی. */
const MAX_AMOUNT = 1_000_000_000_000_000;

/** شبا با/بدون فاصله و حروف کوچک را به شکل استاندارد IR + ۲۴ رقم درمی‌آورد. */
const normalizeIban = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const clean = value.replace(/\s+/g, '').toUpperCase();
  return clean === '' ? undefined : clean;
};

/** فیلدهای اختیاریِ فرم‌ها معمولاً رشتهٔ خالی می‌فرستند؛ خالی = تعیین‌نشده. */
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

export class CreateTreasuryAccountDto {
  @IsString()
  @MinLength(1, { message: 'نام حساب را وارد کنید.' })
  @MaxLength(120)
  name: string;

  @IsIn(ACCOUNT_TYPES, { message: 'نوع حساب نامعتبر است.' })
  type: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(40)
  accountNumber?: string;

  @IsOptional()
  @Transform(normalizeIban)
  @Matches(/^IR\d{24}$/, { message: 'شماره شبا باید با IR و ۲۴ رقم باشد.' })
  iban?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  branchName?: string;

  @IsOptional()
  @IsInt({ message: 'موجودی اولیه باید عدد صحیح ریال باشد.' })
  @Min(0, { message: 'موجودی اولیه نمی‌تواند منفی باشد.' })
  @Max(MAX_AMOUNT)
  balance?: number;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(40)
  posTerminalId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateTreasuryAccountDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(1, { message: 'نام حساب را وارد کنید.' })
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(40)
  accountNumber?: string;

  @IsOptional()
  @Transform(normalizeIban)
  @Matches(/^IR\d{24}$/, { message: 'شماره شبا باید با IR و ۲۴ رقم باشد.' })
  iban?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  branchName?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(40)
  posTerminalId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class RegisterChequeDto {
  @IsString()
  @MinLength(1, { message: 'شماره چک الزامی است.' })
  @MaxLength(40)
  number: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(/^\d{16}$/, { message: 'شناسه صیادی باید ۱۶ رقم باشد.' })
  sayadId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(SAYAD_STATUSES, { message: 'وضعیت صیادی نامعتبر است.' })
  sayadStatus?: string;

  @IsOptional()
  @IsIn(CHEQUE_TYPES, { message: 'نوع چک باید دریافتی یا پرداختی باشد.' })
  chequeType?: string;

  /** طرف حساب چک دستی: مشتری برای دریافتی، تأمین‌کننده برای پرداختی. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'شناسهٔ مشتری معتبر نیست.' })
  customerId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'شناسهٔ تأمین‌کننده معتبر نیست.' })
  supplierId?: string;

  @IsInt({ message: 'مبلغ چک باید عدد صحیح ریال باشد.' })
  @Min(1, { message: 'مبلغ چک باید بزرگ‌تر از صفر باشد.' })
  @Max(MAX_AMOUNT)
  amount: number;

  @IsString()
  @MinLength(1, { message: 'نام بانک الزامی است.' })
  @MaxLength(80)
  bankName: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  branch?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(120)
  holderName?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(20)
  drawerNationalId?: string;

  @IsDateString({}, { message: 'تاریخ سررسید معتبر نیست.' })
  dueDate: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateSayadStatusDto {
  @IsIn(SAYAD_STATUSES, {
    message:
      'وضعیت صیادی باید یکی از مقادیر UNREGISTERED، REGISTERED، CONFIRMED یا REJECTED باشد.',
  })
  sayadStatus: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(/^\d{16}$/, { message: 'شناسه صیادی باید ۱۶ رقم باشد.' })
  sayadId?: string;
}

export class DepositChequeDto {
  @IsUUID('4', { message: 'حساب مقصد معتبر نیست.' })
  targetAccountId: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString({}, { message: 'تاریخ سپردن معتبر نیست.' })
  depositDate?: string;
}

export class ClearChequeDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'حساب مقصد معتبر نیست.' })
  targetAccountId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString({}, { message: 'تاریخ وصول معتبر نیست.' })
  clearDate?: string;
}

export class BounceChequeDto {
  @IsString()
  @MinLength(1, { message: 'علت برگشت الزامی است.' })
  @MaxLength(500)
  bounceReason: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString({}, { message: 'تاریخ برگشت معتبر نیست.' })
  bouncedDate?: string;
}

export class EndorseChequeDto {
  @IsString()
  @MinLength(1, { message: 'نام شخص/تأمین‌کنندهٔ مقصد الزامی است.' })
  @MaxLength(160)
  endorsedTo: string;

  /** تأمین‌کننده‌ای که چک بابت تسویه به او خرج می‌شود (برای سند حسابداری). */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'شناسهٔ تأمین‌کننده معتبر نیست.' })
  supplierId?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString({}, { message: 'تاریخ خرج‌کردن چک معتبر نیست.' })
  endorsedDate?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class TransferFundsDto {
  @IsUUID('4', { message: 'حساب مبدا معتبر نیست.' })
  sourceAccountId: string;

  @IsUUID('4', { message: 'حساب مقصد معتبر نیست.' })
  targetAccountId: string;

  @IsInt({ message: 'مبلغ انتقال باید عدد صحیح ریال باشد.' })
  @Min(1, { message: 'مبلغ انتقال باید بزرگ‌تر از صفر باشد.' })
  @Max(MAX_AMOUNT)
  amount: number;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(60)
  trackingCode?: string;

  @IsString()
  @MinLength(1, { message: 'شرح انتقال الزامی است.' })
  @MaxLength(300)
  description: string;
}

/** یک قاعدهٔ نگاشت روش پرداخت به حساب خزانه. */
export class TreasuryPaymentRuleDto {
  @IsIn(['CASH', 'CARD', 'CHEQUE', 'CREDIT'], {
    message: 'روش پرداخت نامعتبر است.',
  })
  method: string;

  /** خالی/تهی یعنی این روش نگاشت نداشته باشد. */
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4', { message: 'حساب خزانه معتبر نیست.' })
  treasuryAccountId?: string;
}

export class UpdateTreasuryPaymentRulesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TreasuryPaymentRuleDto)
  rules: TreasuryPaymentRuleDto[];
}
