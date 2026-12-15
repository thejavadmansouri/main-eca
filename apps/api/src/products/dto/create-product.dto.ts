import {
  IsString,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateProductDto {
  @IsString()
  name: string;

  /**
   * کد کالا = کد حسابداری. اگر داده نشود، سیستم عدد بعدی دنباله را می‌دهد،
   * چون همین عدد روی لیبل به‌صورت بارکد چاپ می‌شود و کالای بی‌کد قابل
   * برچسب‌زدن نیست.
   */
  @IsOptional()
  @IsString()
  sku?: string;

  @IsOptional()
  @IsString()
  internalBarcode?: string;

  @IsOptional()
  @IsString()
  factoryBarcode?: string;

  @IsOptional()
  @IsString()
  partNumber?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  unit?: string; // واحد: عدد، جفت، کارتن، متر

  @IsOptional()
  @IsNumber()
  weight?: number;

  @IsOptional()
  @IsString()
  dimensions?: string;

  @IsOptional()
  @IsString()
  material?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  thicknessMm?: number;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  brandId?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  vehicleModelId?: string;

  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsOptional()
  @IsNumber()
  purchasePrice?: number;

  /** تاریخ اثر قیمت خرید (ISO). بدون آن، زمان ثبت استفاده می‌شود. */
  @IsOptional()
  @IsString()
  purchasePriceAt?: string;

  @IsOptional()
  @IsNumber()
  salePrice?: number;

  @IsOptional()
  @IsNumber()
  wholesalePrice?: number;

  /** قیمتِ چهارم — عددِ آزادِ مدیر (چانه‌زنی/مشتری خاص). */
  @IsOptional()
  @IsNumber()
  managerPrice?: number;

  @IsOptional()
  @IsNumber()
  minStock?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /**
   * روی سایت عمومی دیده شود؟
   *
   * پیش‌فرضِ دیتابیس `false` است و عمداً: کاتالوگِ ۳۳ هزار قلمی بدون عکس و
   * توضیح، فروشگاه اینترنتی نیست. مدیر همان چند صد قلمی را که عکس و قیمت
   * دارند روشن می‌کند.
   */
  @IsOptional()
  @IsBoolean()
  showOnline?: boolean;

  /** قیمت پیش از تخفیف. باید از `salePrice` بیشتر باشد وگرنه بی‌اثر است. */
  @IsOptional()
  @IsNumber()
  compareAtPrice?: number;

  @IsOptional()
  @IsString()
  image?: string;
}
