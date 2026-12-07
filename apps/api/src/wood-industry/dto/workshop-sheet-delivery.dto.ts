import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/**
 * یک قلمِ تحویل به کارگاه.
 *
 * `purchaseLineId` همان شناسه‌ی ردیفِ `InventoryLog` فاکتور خرید است (ریدیف‌های
 * فاکتور خرید جدول جدا ندارند). `productId` فقط برای سازگاری و وقتی است که یک
 * کالا در این فاکتور تنها یک ردیف داشته باشد؛ اگر چند ردیف با همان کالا باشد،
 * فرستادن `purchaseLineId` اجباری است.
 *
 * `quantity` تعداد واقعیِ همین تحویل است، نه کلِ تعداد خریداری‌شده. تحویل دوم از
 * همان ردیف فقط باقی‌مانده را می‌آورد و سرویس جمعِ تحویل‌های قبلی را کم می‌کند.
 */
export class DeliverPurchasedSheetLineDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  purchaseLineId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  productId?: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class DeliverPurchasedSheetsDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(120)
  deliveryRef: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DeliverPurchasedSheetLineDto)
  lines: DeliverPurchasedSheetLineDto[];
}
