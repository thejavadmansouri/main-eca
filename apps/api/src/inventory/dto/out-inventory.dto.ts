import { IsString, IsNotEmpty, IsInt, Min, IsOptional, IsNumber } from 'class-validator';
import { Type } from 'class-transformer';

export class OutInventoryDto {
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

  @IsString()
  @IsOptional()
  note?: string;

  @IsString()
  @IsOptional()
  userId?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
