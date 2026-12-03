import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  IsBoolean,
} from 'class-validator';

export class SendOtpDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  mobile?: string;
}

export class LoginOtpDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  mobile?: string;

  @IsString()
  code: string;
}

export class LoginPasswordDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  mobile?: string;

  @IsString()
  password: string;
}

export class CuttingEstimateItemDto {
  @IsOptional()
  @IsString()
  partName?: string;

  @IsOptional()
  @IsNumber()
  lengthMm?: number;

  @IsOptional()
  @IsNumber()
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  length?: number;

  @IsOptional()
  @IsNumber()
  width?: number;

  @IsOptional()
  @IsNumber()
  quantity?: number;

  @IsOptional()
  @IsNumber()
  pvcEdgesCount?: number;

  @IsOptional()
  @IsString()
  materialType?: string;

  @IsOptional()
  @IsString()
  edgeL1?: string;

  @IsOptional()
  @IsString()
  edgeL2?: string;

  @IsOptional()
  @IsString()
  edgeW1?: string;

  @IsOptional()
  @IsString()
  edgeW2?: string;
}

export class EstimateCuttingOrderDto {
  @IsOptional()
  @IsArray()
  items?: CuttingEstimateItemDto[];

  @IsOptional()
  @IsArray()
  parts?: CuttingEstimateItemDto[];

  @IsOptional()
  @IsString()
  sheetMaterial?: string;

  @IsOptional()
  @IsNumber()
  sheetPriceRials?: number;

  @IsOptional()
  @IsNumber()
  cutPricePerSheet?: number;

  @IsOptional()
  @IsNumber()
  pvcPricePerMeter?: number;
}

export class CreateClientTicketDto {
  @IsString()
  subject: string;

  @IsOptional()
  @IsString()
  orderId?: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsArray()
  photos?: string[];

  @IsOptional()
  @IsBoolean()
  warrantyCovered?: boolean;
}

/** پاسخ مشتری به تیکت موجود از داخل پرتال. */
export class ReplyClientTicketDto {
  @IsString()
  message: string;

  @IsOptional()
  @IsArray()
  photos?: string[];
}
