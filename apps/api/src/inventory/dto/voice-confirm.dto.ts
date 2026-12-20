import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class VoiceConfirmDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسه کالا الزامی است' })
  productId: string;

  @IsString()
  @IsNotEmpty({ message: 'بارکد موقعیت الزامی است' })
  locationBarcode: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsString()
  @IsNotEmpty({ message: 'شناسه جلسه الزامی است' })
  sessionId: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
