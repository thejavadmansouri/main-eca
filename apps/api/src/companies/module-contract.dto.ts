import { Type } from 'class-transformer';
import { IsDateString, Matches, IsOptional, ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsUUID, Max, Min, ValidateNested } from 'class-validator';

export const MODULE_CODES = ['accounting', 'treasury', 'inventory', 'purchase', 'sales', 'crm', 'hr', 'production', 'shop', 'appointments'] as const;
class ContractLine {
  @IsIn(MODULE_CODES) code: string;
  @IsInt() @Min(0) @Max(1000000000000) priceToman: number;
}

export class ModuleContractDto {
  @IsUUID() id: string;
  @IsIn(['once', 'monthly', 'yearly']) period: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MODULE_CODES.length) @ArrayUnique((line: ContractLine) => line?.code)
  @ValidateNested({ each: true }) @Type(() => ContractLine) lines: ContractLine[];
}

export class ActivateContractDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) startsOn: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) endsOn?: string;
}
