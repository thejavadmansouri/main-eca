import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/** انواع مدرک پرسنلی که سرور می‌پذیرد. */
export const HR_DOCUMENT_TYPES = [
  'BIRTH_CERTIFICATE',
  'NATIONAL_ID',
  'CHEQUE',
  'CONTRACT',
  'OTHER',
] as const;

export type HrDocumentType = (typeof HR_DOCUMENT_TYPES)[number];

export class OnboardingEmployeeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  personnelCode: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  nationalId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  mobile: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  jobTitle: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  birthCertificate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  fatherName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  emergencyPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  bloodType?: string;

  @IsOptional()
  @IsIn(['MALE', 'FEMALE'])
  gender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  militaryStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  insuranceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  bankAccount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  iban?: string;

  @IsOptional()
  @IsIn(['SINGLE', 'MARRIED'])
  maritalStatus?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  childrenCount?: number;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  hireDate?: string;
}

export class OnboardingContractDto {
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000)
  initialDailySalary: number;

  @IsOptional()
  @IsIn(['FIXED_TERM', 'PERMANENT', 'PROBATION', 'CONTRACTOR'])
  contractType?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class OnboardingDocumentDto {
  /** شناسه‌ی سمت کلاینت — فقط برای تطبیق پاسخ با فرم استفاده می‌شود. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientDocId?: string;

  @IsIn(HR_DOCUMENT_TYPES as unknown as string[])
  type: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  chequeNumber?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  chequeAmount?: number;

  @IsOptional()
  @IsIn(['RIAL', 'TOMAN'])
  chequeCurrency?: string;
}

export class OnboardingAccountDto {
  @IsIn(['NONE', 'LINK', 'CREATE'])
  mode: 'NONE' | 'LINK' | 'CREATE';

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username?: string;

  /** رمز اولیه؛ اگر نیاید سرور یک رمز تصادفی می‌سازد. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  password?: string;

  @IsOptional()
  @IsIn(['STAFF', 'SALES', 'MANAGER', 'ADMIN'])
  role?: string;

  @IsOptional()
  @IsBoolean()
  canManageSite?: boolean;
}

export class CreateHrOnboardingDto {
  /** کلید یکتای درخواست — ارسال دوباره پروندهٔ تکراری نمی‌سازد. */
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  clientRequestId: string;

  @ValidateNested()
  @Type(() => OnboardingEmployeeDto)
  employee: OnboardingEmployeeDto;

  @ValidateNested()
  @Type(() => OnboardingContractDto)
  contract: OnboardingContractDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OnboardingAccountDto)
  account?: OnboardingAccountDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => OnboardingDocumentDto)
  documents?: OnboardingDocumentDto[];
}

export class CreateEmployeeDocumentDto {
  @IsIn(HR_DOCUMENT_TYPES as unknown as string[])
  type: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  chequeNumber?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  chequeAmount?: number;

  @IsOptional()
  @IsIn(['RIAL', 'TOMAN'])
  chequeCurrency?: string;
}

export class ManageEmployeeAccountDto {
  @IsIn(['NONE', 'LINK', 'CREATE'])
  mode: 'NONE' | 'LINK' | 'CREATE';

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  password?: string;

  @IsOptional()
  @IsIn(['STAFF', 'SALES', 'MANAGER', 'ADMIN'])
  role?: string;
}
