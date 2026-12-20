import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '@prisma/client';

/** ساخت کاربر جدید — فقط مدیر. نقش پیش‌فرض (وقتی نفرستاده شود) STAFF است. */
export class CreateUserDto {
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  /** فرانت حداقل ۶ کاراکتر را در فرم اعمال می‌کند — اینجا هم همان قانون. */
  @IsString()
  @MinLength(6)
  password: string;

  @IsString()
  @MaxLength(100)
  fullName: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  /** دسترسی به فروشگاه اینترنتی — مستقل از نقش.
   *  اگر نفرستاده شود، برای ADMIN/MANAGER خودکار true می‌شود. */
  @IsOptional()
  @IsBoolean()
  canManageSite?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  employeeId?: string;
}

/** تغییر نقش کاربر — فقط مدیر. */
export class ChangeRoleDto {
  @IsEnum(Role)
  role: Role;
}

/** تغییر پرچمِ «مدیر سایت» — فقط مدیر. */
export class ChangeSiteAccessDto {
  @IsBoolean()
  canManageSite: boolean;
}

/** بازنشانی رمز کاربر — فقط مدیر. */
export class ChangePasswordDto {
  @IsString()
  @MinLength(6)
  password: string;
}

/** تغییر رمز عبور توسط خود کاربر با تأیید رمز فعلی. */
export class ChangeOwnPasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword: string;

  @IsString()
  @MinLength(6)
  newPassword: string;
}

export class UpdatePermissionsDto {
  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}

export class ToggleActiveDto {
  @IsBoolean()
  isActive: boolean;
}

/** ذخیره تنظیمات شخصی‌سازی منوی سمت راست (سایدبار) برای کاربر جاری. */
export class UpdateSidebarConfigDto {
  @IsOptional()
  @IsObject()
  config: Record<string, unknown> | null;
}
