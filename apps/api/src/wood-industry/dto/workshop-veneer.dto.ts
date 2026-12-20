import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export const VENEER_STOCK_KINDS = [
  'PVC_MEMBRANE_ROLL',
  'FLEECE_VENEER_ROLL',
  'NATURAL_VENEER_BUNDLE',
] as const;

export const VENEER_GRAIN_DIRECTIONS = ['LENGTHWISE', 'NONE'] as const;

export const VENEER_PRESS_STATIONS = ['VACUUM', 'VENEER_PRESS'] as const;

export class CreateVeneerStockDto {
  @IsOptional()
  @IsString()
  barcode?: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  @IsIn(VENEER_STOCK_KINDS)
  stockKind?: 'PVC_MEMBRANE_ROLL' | 'FLEECE_VENEER_ROLL' | 'NATURAL_VENEER_BUNDLE';

  @IsString()
  colorCode!: string;

  @IsOptional()
  @IsString()
  colorName?: string;

  @IsOptional()
  @IsString()
  finishType?: string;

  @IsNumber()
  @Min(30)
  widthMm!: number;

  @IsNumber()
  @Min(100)
  initialLengthMm!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  remainingLengthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.05)
  thicknessMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  leafCount?: number;

  @IsOptional()
  @IsString()
  @IsIn(VENEER_GRAIN_DIRECTIONS)
  grainDirection?: 'LENGTHWISE' | 'NONE';

  @IsOptional()
  @IsString()
  warehouseId?: string;

  @IsOptional()
  @IsString()
  shelfLocation?: string;

  @IsOptional()
  @IsString()
  lotNumber?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPricePerSqM?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  lowStockThresholdMm?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateVeneerStockDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsOptional()
  @IsString()
  colorName?: string;

  @IsOptional()
  @IsString()
  finishType?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  remainingLengthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  remainingLeaves?: number;

  @IsOptional()
  @IsString()
  shelfLocation?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPricePerSqM?: number;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class VeneerLayoutPartDto {
  @IsOptional()
  @IsString()
  partId?: string;

  @IsString()
  partName!: string;

  @IsNumber()
  @Min(20)
  lengthMm!: number;

  @IsNumber()
  @Min(20)
  widthMm!: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  thicknessMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsString()
  grainDirection?: string;
}

export class PlanVeneerLayoutDto {
  @IsOptional()
  @IsString()
  veneerStockId?: string;

  @IsOptional()
  @IsNumber()
  @Min(50)
  rollWidthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(100)
  remainingLengthMm?: number;

  @IsOptional()
  @IsString()
  @IsIn(VENEER_STOCK_KINDS)
  stockKind?: 'PVC_MEMBRANE_ROLL' | 'FLEECE_VENEER_ROLL' | 'NATURAL_VENEER_BUNDLE';

  @IsOptional()
  @IsString()
  @IsIn(VENEER_GRAIN_DIRECTIONS)
  grainDirection?: 'LENGTHWISE' | 'NONE';

  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VeneerLayoutPartDto)
  parts?: VeneerLayoutPartDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  edgeAllowanceMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  partGapMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(300)
  maxBedLengthMm?: number;

  @IsOptional()
  @IsBoolean()
  allowGrainRotation?: boolean;

  @IsOptional()
  @IsString()
  @IsIn(VENEER_PRESS_STATIONS)
  stationCode?: 'VACUUM' | 'VENEER_PRESS';

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsOptional()
  @IsBoolean()
  filterByStation?: boolean;

  @IsOptional()
  @IsBoolean()
  filterByColor?: boolean;
}

export class ConsumeVeneerStockDto {
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsString()
  veneerStockId!: string;

  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsNumber()
  @Min(1)
  usedLengthMm!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usedLeaves?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  partsCount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  netPiecesAreaSqM?: number;

  @IsOptional()
  layoutSnapshot?: unknown;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  autoPrintLabel?: boolean;
}
