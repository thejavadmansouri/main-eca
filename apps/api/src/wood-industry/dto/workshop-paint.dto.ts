import { IsIn, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class ReadNetworkScaleDto {
  @IsString()
  endpoint!: string;

  @IsOptional()
  @IsNumber()
  @Min(300)
  @Max(8000)
  timeoutMs?: number;
}

export class RecalculatePaintRecipeDto {
  @IsString()
  @IsIn(['POLYURETHANE', 'POLYESTER', 'SEALER_CLEAR', 'STAIN'])
  coatingType!: 'POLYURETHANE' | 'POLYESTER' | 'SEALER_CLEAR' | 'STAIN';

  @IsNumber()
  @Min(0.01)
  surfaceAreaSqM!: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  coatsCount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualBaseGrams?: number;
}
