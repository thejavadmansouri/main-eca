import { IsOptional, IsString, IsIn, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export const INVENTORY_LOG_FILTER_ACTIONS = [
  'IN',
  'OUT',
  'TRANSFER',
  'ADJUST',
  'SALE',
  'RETURN',
] as const;

export const MAX_INVENTORY_LOGS_LIMIT = 200;

export class QueryInventoryLogsDto {
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsString() locationId?: string;
  @IsOptional()
  @IsIn(INVENTORY_LOG_FILTER_ACTIONS)
  action?: string;
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INVENTORY_LOGS_LIMIT)
  limit?: number = 20;
}
