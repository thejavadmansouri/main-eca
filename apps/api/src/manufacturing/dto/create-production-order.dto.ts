import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateProductionOrderDto {
  @IsOptional() @IsString() code?: string;
  @IsString() bomId!: string;
  @IsString() productId!: string;
  @IsNumber() targetQuantity!: number;
  @IsOptional() @IsNumber() priority?: number;
  @IsOptional() @IsString() startDate?: string;
  @IsOptional() @IsString() dueDate?: string;
  @IsOptional() @IsString() warehouseId?: string;
  @IsOptional() @IsString() targetWarehouseId?: string;
  @IsOptional() @IsString() companyId?: string;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() notes?: string;
}

export class MaterialIssueItemInput {
  @IsString() materialId!: string;
  @IsInt() @Min(1) quantity!: number;
  @IsString() locationId!: string;
  @IsOptional() @IsNumber() @Min(0) unitCost?: number;
}

export class IssueMaterialsDto {
  @IsArray() @ValidateNested({each: true}) @Type(() => MaterialIssueItemInput)
  issues!: MaterialIssueItemInput[];
}

export class UpdateOperationProgressDto {
  @IsString()
  status!: 'PENDING' | 'IN_PROGRESS' | 'DONE';

  @IsOptional()
  @IsNumber()
  actualMinutes?: number;

  @IsOptional()
  @IsString()
  operatorName?: string;
}

export class RecordQualityCheckDto {
  @IsOptional()
  @IsString()
  inspectorName?: string;

  @IsBoolean()
  passed!: boolean;

  @IsOptional()
  @IsObject()
  checklist?: Record<string, boolean>;

  @IsOptional()
  @IsString()
  defects?: string;
}

export class CompleteOrderDto {
  @IsNumber()
  @Min(0)
  completedQuantity!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  scrapQuantity?: number;

  @IsOptional()
  @IsString()
  targetLocationId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  laborCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  overheadCost?: number;
}
