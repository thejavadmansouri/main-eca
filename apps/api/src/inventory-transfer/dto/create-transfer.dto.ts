import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CreateTransferDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسه کالا الزامی است' })
  productId: string;

  @IsString()
  @IsNotEmpty({ message: 'مکان مبدأ الزامی است' })
  fromLocationId: string;

  @IsString()
  @IsNotEmpty({ message: 'مکان مقصد الزامی است' })
  toLocationId: string;

  @IsInt({ message: 'تعداد باید عدد صحیح باشد' })
  @Min(1, { message: 'تعداد باید حداقل ۱ باشد' })
  quantity: number;

  @IsOptional()
  @IsString()
  note?: string;
}
