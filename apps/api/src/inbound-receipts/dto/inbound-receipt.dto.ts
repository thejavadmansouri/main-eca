import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class InboundReceiptItemDto {
  @IsOptional()
  @IsString()
  productId?: string;

  @IsString()
  name: string;

  @IsNumber()
  quantity: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsNumber()
  thicknessMm?: number;

  @IsOptional()
  @IsString()
  dimensions?: string;
}

export class CreateInboundReceiptDto {
  @IsString()
  supplierName: string;

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsString()
  truckPlate?: string;

  @IsOptional()
  @IsString()
  waybillNumber?: string;

  @IsString()
  warehouseId: string;

  @IsOptional()
  @IsNumber()
  itemCount?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  items?: InboundReceiptItemDto[];
}

export class VerifyInboundReceiptDto {
  @IsString()
  verifiedBy: string;

  @IsIn(['VERIFIED', 'REJECTED'])
  status: 'VERIFIED' | 'REJECTED';

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateInboundReceiptDto {
  @IsOptional()
  @IsString()
  supplierName?: string;

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsString()
  truckPlate?: string;

  @IsOptional()
  @IsString()
  waybillNumber?: string;

  @IsOptional()
  @IsString()
  warehouseId?: string;

  @IsOptional()
  @IsNumber()
  itemCount?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsIn(['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'CANCELLED'])
  status?: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'CANCELLED';

  @IsOptional()
  @IsArray()
  items?: InboundReceiptItemDto[];
}

export class AdjustInboundReceiptQuantityDto {
  @IsOptional()
  @IsNumber()
  itemIndex?: number;

  @IsOptional()
  @IsNumber()
  delta?: number;

  @IsOptional()
  @IsNumber()
  quantity?: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
