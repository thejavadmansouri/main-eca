import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';

export class BomItemInput {
  @IsString()
  materialId!: string;
  @IsNumber()
  quantity!: number;
  @IsOptional() @IsString()
  unit?: string;
  @IsOptional() @IsNumber()
  scrapPercentage?: number;
  @IsOptional() @IsString()
  note?: string;
}

export class BomOperationInput {
  @IsString()
  workstationId!: string;
  @IsNumber()
  step!: number;
  @IsString()
  title!: string;
  @IsOptional() @IsNumber()
  durationMinutes?: number;
  @IsOptional() @IsString()
  instructions?: string;
}

export class CreateBomDto {
  @IsString()
  code!: string;
  @IsString()
  name!: string;
  @IsString()
  productId!: string;
  @IsOptional() @IsNumber()
  quantity?: number;
  @IsOptional() @IsString()
  unit?: string;
  @IsOptional() @IsString()
  routingNote?: string;
  @IsOptional() @IsNumber()
  estimatedLaborCost?: number;
  @IsOptional() @IsNumber()
  estimatedOverheadCost?: number;
  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsArray() @ValidateNested({ each: true }) @Type(() => BomItemInput)
  items!: BomItemInput[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BomOperationInput)
  operations?: BomOperationInput[];
}
