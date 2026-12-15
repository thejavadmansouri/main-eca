import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateRepairOrderDto {
  @IsString()
  customerId: string;

  @IsOptional()
  @IsString()
  technicianId?: string;

  @IsString()
  deviceType: string;

  @IsString()
  brandAndModel: string;

  @IsOptional()
  @IsString()
  serialNumber?: string;

  @IsOptional()
  @IsString()
  accessories?: string;

  @IsString()
  customerProblem: string;

  @IsOptional()
  @IsBoolean()
  isUnderWarranty?: boolean;

  @IsOptional()
  @IsString()
  warrantyExpireDate?: string;

  @IsOptional()
  @IsString()
  estimatedReadyAt?: string;

  @IsOptional()
  @IsNumber()
  depositPaid?: number;

  @IsOptional()
  @IsNumber()
  laborCost?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class AddRepairItemDto {
  @IsString()
  productId: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  unitPrice: number;

  @IsOptional()
  @IsBoolean()
  hasOldPart?: boolean;

  @IsOptional()
  @IsString()
  locationId?: string;
}

export class UpdateStatusDto {
  @IsString()
  status: string;

  @IsOptional()
  @IsString()
  technicalReport?: string;

  @IsOptional()
  @IsNumber()
  laborCost?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class SettleRepairDto {
  @IsOptional()
  @IsNumber()
  depositPaid?: number;

  @IsOptional()
  @IsNumber()
  discountAmount?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
