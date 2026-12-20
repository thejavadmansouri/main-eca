import {
  IsString,
  IsNotEmpty,
  IsInt,
  Min,
  IsOptional,
  IsNumber,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateInventoryLogDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسه کالا الزامی است' })
  productId: string;

  @IsString()
  @IsNotEmpty({ message: 'شناسه موقعیت الزامی است' })
  locationId: string;

  @IsInt()
  @Min(1, { message: 'تعداد باید حداقل ۱ باشد' })
  quantity: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @IsOptional()
  @IsBoolean()
  withoutPrice?: boolean;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
